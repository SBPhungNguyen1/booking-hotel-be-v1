import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import {
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/payment.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import {
  isMoney,
  moneyEquals,
  normalizeMoney,
} from '../../common/utils/money.util.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { InitiatePaymentDto } from './dto/initiate-payment.dto.js';
import { PaymentInitiationResponseDto } from './dto/payment-initiation-response.dto.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { RefundsService } from '../refunds/refunds.service.js';
import { PaymentEntity } from './entities/payment.entity.js';
import { PaymentProviderRegistry } from './providers/payment-provider.registry.js';
import type { VerifiedPaymentResult } from './providers/payment-provider.types.js';
import { isRefundPaymentProvider } from './providers/payment-provider.types.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

export interface CreatePaymentAttemptInput {
  payment_method: PaymentMethod;
  amount: string;
  currency: string;
}

export interface PaymentSuccessInput {
  transaction_reference?: string;
  paid_at?: Date;
  amount?: string;
  currency?: string;
}

export interface PaymentFailureInput {
  transaction_reference?: string;
}

// PROCESSED: the event changed a local payment. IGNORED: the event does not
// affect payments. UNMATCHED: the event is valid but no local payment matches
// it; it is acknowledged and logged for investigation, because a retry cannot
// create the missing record.
export type ProviderCallbackOutcome = 'PROCESSED' | 'IGNORED' | 'UNMATCHED';

export interface ProviderCallbackAck {
  received: true;
  outcome: ProviderCallbackOutcome;
  payment_id?: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(PaymentEntity)
    private readonly paymentRepo: Repository<PaymentEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    private readonly bookingsService: BookingsService,
    private readonly i18n: I18nService,

    // Optional so the existing unit tests can instantiate the service with the
    // four original dependencies. Nest always injects them at runtime.
    @Optional()
    private readonly providers?: PaymentProviderRegistry,

    @Optional()
    @InjectRepository(PartnerEntity)
    private readonly partnerRepo?: Repository<PartnerEntity>,

    // Optional so the original unit tests keep their four-dependency and
    // six-dependency constructors. Nest always injects it at runtime.
    @Optional()
    private readonly refundsService?: RefundsService,
  ) {}

  private readonly logger = new Logger(PaymentsService.name);

  private isAdmin(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.ADMIN) ?? false;
  }

  private isPartner(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.PARTNER) ?? false;
  }

  private assertAdminRole(requester: Requester): void {
    if (!this.isAdmin(requester)) {
      throw new ForbiddenException(
        this.i18n.t('errors.payment.adminRequiresAdmin'),
      );
    }
  }

  // Resolves whether the requester owns a hotel that has this booking. The
  // caller's user id always comes from the verified JWT, never from input.
  private async partnerOwnsBooking(
    bookingId: string,
    userId: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    if (!this.partnerRepo) {
      return false;
    }

    const entityManager = manager ?? this.paymentRepo.manager;
    const partnerRepo =
      manager?.getRepository(PartnerEntity) ?? this.partnerRepo;
    const partner = await partnerRepo.findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      return false;
    }

    return entityManager
      .getRepository(BookingItemEntity)
      .createQueryBuilder('item')
      .innerJoin('item.room_type', 'room')
      .innerJoin('room.hotel', 'hotel')
      .where('item.booking_id = :bookingId', { bookingId })
      .andWhere('hotel.partner_id = :partnerId', {
        partnerId: partner.id,
      })
      .getExists();
  }

  // Customers see only their own bookings, partners only bookings of their
  // hotels, and admins everything. Unauthorized reads are reported as 404 so
  // ids cannot be enumerated.
  private async assertBookingAccess(
    booking: Pick<BookingEntity, 'id' | 'customer_id'>,
    requester: Requester,
  ): Promise<void> {
    if (this.isAdmin(requester)) {
      return;
    }

    if (booking.customer_id === requester.sub) {
      return;
    }

    if (
      this.isPartner(requester) &&
      (await this.partnerOwnsBooking(booking.id, requester.sub))
    ) {
      return;
    }

    throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
  }

  async findForBooking(
    bookingId: string,
    requester: Requester,
  ): Promise<PaymentResponseDto[]> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { id: true, customer_id: true },
    });

    if (!booking) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }

    await this.assertBookingAccess(booking, requester);

    const payments = await this.paymentRepo.find({
      where: { booking_id: bookingId },
      order: { created_at: 'DESC' },
    });

    return payments.map((payment) => PaymentResponseDto.fromEntity(payment));
  }

  // Admins inspect the payments of any booking, with no partner ownership
  // check. The shared read stays in findForBooking so the ordering and the
  // response shape cannot drift between the routes.
  async findForBookingAsAdmin(
    bookingId: string,
    requester: Requester,
  ): Promise<PaymentResponseDto[]> {
    this.assertAdminRole(requester);
    return this.findForBooking(bookingId, requester);
  }

  async findOne(id: string, requester: Requester): Promise<PaymentResponseDto> {
    const payment = await this.paymentRepo.findOne({ where: { id } });

    if (!payment) {
      throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
    }

    const booking = await this.bookingRepo.findOne({
      where: { id: payment.booking_id },
      select: { id: true, customer_id: true },
    });

    if (!booking) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }

    await this.assertBookingAccess(booking, requester);

    return PaymentResponseDto.fromEntity(payment);
  }

  // Internal only. A future gateway integration calls this after creating its
  // own provider-side session; it must never be exposed as a customer route.
  async createAttempt(
    bookingId: string,
    input: CreatePaymentAttemptInput,
    manager?: EntityManager,
  ): Promise<PaymentResponseDto> {
    const run = async (
      entityManager: EntityManager,
    ): Promise<PaymentResponseDto> => {
      const bookingRepo = entityManager.getRepository(BookingEntity);
      const booking = await bookingRepo.findOne({
        where: { id: bookingId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking) {
        throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
      }

      if (booking.status !== BookingStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.bookingNotPayable', {
            args: { status: booking.status },
          }),
        );
      }

      const method = input.payment_method.toUpperCase();

      if (!Object.values(PaymentMethod).includes(method as PaymentMethod)) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.invalidMethod'),
        );
      }

      if (
        !isMoney(input.amount) ||
        !moneyEquals(input.amount, booking.total_amount)
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.amountMismatch'),
        );
      }

      if (input.currency.toUpperCase() !== booking.currency.toUpperCase()) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.currencyMismatch'),
        );
      }

      const paymentRepo = entityManager.getRepository(PaymentEntity);
      const existingSuccess = await paymentRepo.findOne({
        where: {
          booking_id: booking.id,
          status: PaymentStatus.SUCCESS,
        },
      });

      if (existingSuccess) {
        throw new ConflictException(
          this.i18n.t('errors.payment.alreadySucceeded'),
        );
      }

      const existingPending = await paymentRepo.findOne({
        where: {
          booking_id: booking.id,
          status: PaymentStatus.PENDING,
        },
      });

      if (existingPending) {
        throw new ConflictException(
          this.i18n.t('errors.payment.duplicatePending'),
        );
      }

      const payment = paymentRepo.create({
        booking_id: booking.id,
        amount: normalizeMoney(input.amount),
        currency: booking.currency.toUpperCase(),
        payment_method: method,
        status: PaymentStatus.PENDING,
        transaction_reference: null,
        paid_at: null,
        failed_at: null,
      });

      return PaymentResponseDto.fromEntity(await paymentRepo.save(payment));
    };

    return manager ? run(manager) : this.paymentRepo.manager.transaction(run);
  }

  // Internal only. Only a trusted provider callback or an internal workflow
  // may call this. Duplicate notifications are idempotent.
  async processSuccess(
    paymentId: string,
    input: PaymentSuccessInput,
  ): Promise<PaymentResponseDto> {
    return this.paymentRepo.manager.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(PaymentEntity);
      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
      }

      if (payment.status === PaymentStatus.SUCCESS) {
        if (
          input.transaction_reference &&
          payment.transaction_reference &&
          input.transaction_reference !== payment.transaction_reference
        ) {
          throw new ConflictException(
            this.i18n.t('errors.payment.transactionReferenceConflict'),
          );
        }

        return PaymentResponseDto.fromEntity(payment);
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.cannotSucceed', {
            args: { status: payment.status },
          }),
        );
      }

      const bookingRepo = manager.getRepository(BookingEntity);
      const booking = await bookingRepo.findOne({
        where: { id: payment.booking_id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking) {
        throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
      }

      if (
        input.amount !== undefined &&
        (!isMoney(input.amount) ||
          !moneyEquals(input.amount, booking.total_amount))
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.amountMismatch'),
        );
      }

      if (
        input.currency !== undefined &&
        input.currency.toUpperCase() !== booking.currency.toUpperCase()
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.currencyMismatch'),
        );
      }

      if (
        booking.status === BookingStatus.CANCELLED ||
        booking.status === BookingStatus.EXPIRED ||
        booking.status === BookingStatus.COMPLETED
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.bookingNotConfirmable', {
            args: { status: booking.status },
          }),
        );
      }

      // A different attempt may already have confirmed the booking.
      if (booking.status === BookingStatus.CONFIRMED) {
        const otherSuccess = await paymentRepo.findOne({
          where: {
            booking_id: booking.id,
            status: PaymentStatus.SUCCESS,
          },
        });

        if (otherSuccess && otherSuccess.id !== payment.id) {
          throw new ConflictException(
            this.i18n.t('errors.payment.alreadySucceeded'),
          );
        }
      }

      if (input.transaction_reference) {
        const duplicateReference = await paymentRepo.findOne({
          where: { transaction_reference: input.transaction_reference },
        });

        if (duplicateReference && duplicateReference.id !== payment.id) {
          throw new ConflictException(
            this.i18n.t('errors.payment.transactionReferenceConflict'),
          );
        }
      }

      if (booking.status === BookingStatus.PENDING) {
        await this.bookingsService.applyStatusTransition(
          manager,
          booking,
          BookingStatus.CONFIRMED,
          null,
          'Payment confirmed',
        );
      }

      payment.status = PaymentStatus.SUCCESS;
      payment.paid_at = input.paid_at ?? new Date();
      payment.failed_at = null;

      if (input.transaction_reference) {
        payment.transaction_reference = input.transaction_reference;
      }

      return PaymentResponseDto.fromEntity(await paymentRepo.save(payment));
    });
  }

  // Internal only. A failed attempt never cancels the booking by itself.
  async processFailure(
    paymentId: string,
    input: PaymentFailureInput,
  ): Promise<PaymentResponseDto> {
    return this.paymentRepo.manager.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(PaymentEntity);
      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
      }

      if (payment.status === PaymentStatus.SUCCESS) {
        throw new ConflictException(
          this.i18n.t('errors.payment.cannotFailSucceeded'),
        );
      }

      if (payment.status === PaymentStatus.FAILED) {
        return PaymentResponseDto.fromEntity(payment);
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.cannotFail', {
            args: { status: payment.status },
          }),
        );
      }

      payment.status = PaymentStatus.FAILED;
      payment.failed_at = new Date();

      if (input.transaction_reference) {
        payment.transaction_reference = input.transaction_reference;
      }

      return PaymentResponseDto.fromEntity(await paymentRepo.save(payment));
    });
  }

  // ---------------------------------------------------------------------------
  // Customer payment initiation
  // ---------------------------------------------------------------------------

  /**
   * Starts a payment for the owner of a PENDING booking. The amount and
   * currency are always read from the booking, never from the client.
   *
   * CASH confirms the booking at the hotel and leaves the payment PENDING
   * until an authorised Partner or Admin records the collection. Online
   * providers keep the booking PENDING until a verified callback confirms it.
   */
  async initiatePayment(
    bookingId: string,
    dto: InitiatePaymentDto,
    requester: Requester,
  ): Promise<PaymentInitiationResponseDto> {
    if (!this.providers) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerDisabled', {
          args: { provider: dto.payment_method },
        }),
      );
    }

    // Fails fast when the provider is disabled or not configured. There is
    // no fallback to another method or to MOCK.
    const provider = this.providers.get(dto.payment_method);

    const created = await this.paymentRepo.manager.transaction(
      async (manager) => {
        const bookingRepo = manager.getRepository(BookingEntity);
        const booking = await bookingRepo.findOne({
          where: { id: bookingId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!booking || booking.customer_id !== requester.sub) {
          throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
        }

        if (booking.status !== BookingStatus.PENDING) {
          throw new BadRequestException(
            this.i18n.t('errors.payment.bookingNotPayable', {
              args: { status: booking.status },
            }),
          );
        }

        if (booking.expires_at && booking.expires_at.getTime() <= Date.now()) {
          throw new BadRequestException(
            this.i18n.t('errors.payment.bookingExpired'),
          );
        }

        const payment = await this.createAttempt(
          bookingId,
          {
            payment_method: dto.payment_method,
            amount: booking.total_amount,
            currency: booking.currency,
          },
          manager,
        );

        await manager
          .getRepository(PaymentEntity)
          .update(payment.id, { provider: dto.payment_method });

        if (dto.payment_method === PaymentMethod.CASH) {
          booking.expires_at = null;
          await this.bookingsService.applyStatusTransition(
            manager,
            booking,
            BookingStatus.CONFIRMED,
            requester.sub,
            'Cash payment selected; booking confirmed at hotel',
          );
        }

        return {
          payment,
          booking,
        };
      },
    );

    if (dto.payment_method === PaymentMethod.CASH) {
      return {
        payment_id: created.payment.id,
        payment_method: PaymentMethod.CASH,
        status: PaymentStatus.PENDING,
        payment_url: null,
      };
    }

    let session;

    try {
      session = await provider.createSession({
        paymentId: created.payment.id,
        bookingId: created.booking.id,
        bookingCode: created.booking.booking_code,
        amount: created.booking.total_amount,
        currency: created.booking.currency,
        description: `Booking ${created.booking.booking_code}`,
      });
    } catch (error) {
      // Release the pending attempt so the customer can retry. The booking
      // stays PENDING and keeps its expiry, so the normal job still applies.
      await this.markAttemptFailed(created.payment.id, error);
      throw error;
    }

    await this.attachProviderSession(created.payment.id, session);

    return {
      payment_id: created.payment.id,
      payment_method: session.provider,
      status: PaymentStatus.PENDING,
      payment_url: session.paymentUrl,
    };
  }

  private async attachProviderSession(
    paymentId: string,
    session: {
      provider: PaymentMethod;
      providerReference: string | null;
      paymentUrl: string | null;
    },
  ): Promise<void> {
    await this.paymentRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(PaymentEntity);
      const payment = await repo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.cannotSucceed', {
            args: { status: payment.status },
          }),
        );
      }

      payment.provider = session.provider;
      payment.provider_reference = session.providerReference;
      payment.payment_url = session.paymentUrl;

      await repo.save(payment);
    });
  }

  private async markAttemptFailed(
    paymentId: string,
    error: unknown,
  ): Promise<void> {
    try {
      await this.paymentRepo.manager.transaction(async (manager) => {
        const repo = manager.getRepository(PaymentEntity);
        const payment = await repo.findOne({
          where: { id: paymentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!payment || payment.status !== PaymentStatus.PENDING) {
          return;
        }

        payment.status = PaymentStatus.FAILED;
        payment.failed_at = new Date();
        payment.failure_reason =
          error instanceof Error
            ? error.message.slice(0, 500)
            : 'Provider request failed';

        await repo.save(payment);
      });
    } catch (failure) {
      this.logger.error(
        `Could not mark payment ${paymentId} failed`,
        failure instanceof Error ? failure.stack : undefined,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Provider callbacks
  // ---------------------------------------------------------------------------

  /**
   * Verifies and applies a provider callback. Signature and amount checks
   * happen before any state change, and duplicate deliveries are idempotent.
   */
  async handleProviderCallback(
    method: PaymentMethod,
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<ProviderCallbackAck> {
    if (!this.providers) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerDisabled', {
          args: { provider: method },
        }),
      );
    }

    const provider = this.providers.getOnlineProvider(method);

    // Stripe delivers refund events to the same signed webhook endpoint. They
    // are verified and applied before payment-event handling so a refund
    // update can never be mistaken for a checkout session event.
    if (isRefundPaymentProvider(provider) && provider.verifyRefundWebhook) {
      const refundEvent = provider.verifyRefundWebhook(rawBody, headers);

      if (refundEvent) {
        if (!this.refundsService) {
          this.logger.warn(
            `Refund event for ${refundEvent.providerRefundId} received but refunds are not enabled`,
          );

          return { received: true, outcome: 'IGNORED' };
        }

        await this.refundsService.applyProviderRefundEvent(refundEvent);

        return { received: true, outcome: 'PROCESSED' };
      }
    }

    const result = provider.verifyWebhook(rawBody, headers);

    if (result.status === 'IGNORED') {
      return { received: true, outcome: 'IGNORED' };
    }

    const payment = await this.findPaymentForCallback(result);

    if (!payment) {
      // A signed event that matches no payment is never treated as success and
      // never creates a payment record. Stripe retries non-2xx responses for
      // days, and no retry can create the missing record, so the event is
      // acknowledged and logged once for investigation instead.
      this.logger.warn(
        `Unmatched ${method} webhook ${result.eventId ?? 'without event id'}: no local payment for reference ${result.providerReference}`,
      );

      return { received: true, outcome: 'UNMATCHED' };
    }

    if (payment.payment_method.toUpperCase() !== method) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidMethod'),
      );
    }

    if (!moneyEquals(result.amount, payment.amount)) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.amountMismatch'),
      );
    }

    if (result.currency.toUpperCase() !== payment.currency.toUpperCase()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.currencyMismatch'),
      );
    }

    if (result.status === 'FAILED') {
      try {
        await this.processFailure(payment.id, {
          transaction_reference: result.transactionReference ?? undefined,
        });
      } catch (error) {
        // A failure notification can arrive after a success (out of order).
        // The successful payment must win, and the provider must not retry
        // forever, so an already-successful payment is acknowledged.
        const current = await this.paymentRepo.findOne({
          where: { id: payment.id },
          select: { status: true },
        });

        if (current?.status !== PaymentStatus.SUCCESS) {
          throw error;
        }
      }

      return { received: true, outcome: 'PROCESSED', payment_id: payment.id };
    }

    try {
      await this.processSuccess(payment.id, {
        transaction_reference: result.transactionReference ?? undefined,
        paid_at: result.paidAt ?? undefined,
        amount: result.amount,
        currency: result.currency,
      });
    } catch (error) {
      // The booking may have expired or been cancelled while the customer
      // was paying. Never confirm it late; record the captured payment and
      // refund it in full because there is no stay behind the money.
      const booking = await this.bookingRepo.findOne({
        where: { id: payment.booking_id },
        select: { status: true },
      });

      if (
        booking &&
        (booking.status === BookingStatus.CANCELLED ||
          booking.status === BookingStatus.EXPIRED ||
          booking.status === BookingStatus.COMPLETED)
      ) {
        await this.markLateSuccess(payment.id, result);

        if (this.refundsService) {
          try {
            const refund = await this.refundsService.createLatePaymentRefund(
              payment.id,
              'Payment captured after the booking was cancelled, expired or completed',
            );

            if (refund) {
              await this.refundsService.processRefunds([refund.id]);
            }
          } catch (error) {
            // The webhook is still acknowledged so the provider does not retry
            // forever; the payment and refund failure stay auditable.
            this.logger.error(
              `Could not create a late-payment refund for ${payment.id}`,
              error instanceof Error ? error.stack : undefined,
            );
          }
        }

        return { received: true, outcome: 'PROCESSED', payment_id: payment.id };
      }

      throw error;
    }

    return { received: true, outcome: 'PROCESSED', payment_id: payment.id };
  }

  // Matches the verified event to a local payment. The provider reference is
  // the reliable key. The payment id in the provider metadata is only a
  // fallback for an attempt whose reference was never stored, and the event
  // never overwrites a different reference.
  private async findPaymentForCallback(
    result: VerifiedPaymentResult,
  ): Promise<PaymentEntity | null> {
    const byReference = await this.paymentRepo.findOne({
      where: { provider_reference: result.providerReference },
    });

    if (byReference) {
      return byReference;
    }

    if (!result.internalPaymentId) {
      return null;
    }

    const byMetadata = await this.paymentRepo.findOne({
      where: { id: result.internalPaymentId },
    });

    if (!byMetadata || byMetadata.provider_reference) {
      return null;
    }

    await this.paymentRepo.update(byMetadata.id, {
      provider_reference: result.providerReference,
    });
    byMetadata.provider_reference = result.providerReference;

    return byMetadata;
  }

  private async markLateSuccess(
    paymentId: string,
    result: {
      transactionReference: string | null;
      amount: string;
      currency: string;
      paidAt: Date | null;
    },
  ): Promise<void> {
    await this.paymentRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(PaymentEntity);
      const payment = await repo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment || payment.status === PaymentStatus.SUCCESS) {
        return;
      }

      payment.status = PaymentStatus.SUCCESS;
      payment.paid_at = result.paidAt ?? new Date();
      payment.failure_reason =
        'Paid after the booking was cancelled, expired or completed; a full refund is created';

      if (result.transactionReference) {
        payment.transaction_reference = result.transactionReference;
      }

      await repo.save(payment);
    });
  }

  // ---------------------------------------------------------------------------
  // Cash collection
  // ---------------------------------------------------------------------------

  /**
   * Records the actual cash collection. Only a Partner that owns the booking's
   * hotel or an Admin may call this. The customer can never call it, and it
   * can never mark an online payment successful.
   */
  async confirmCashCollection(
    bookingId: string,
    paymentId: string,
    requester: Requester,
  ): Promise<PaymentResponseDto> {
    const isAdmin = this.isAdmin(requester);

    if (!isAdmin && !this.isPartner(requester)) {
      throw new ForbiddenException(
        this.i18n.t('errors.payment.cashRequiresPartnerOrAdmin'),
      );
    }

    return this.paymentRepo.manager.transaction(async (manager) => {
      const booking = await manager.getRepository(BookingEntity).findOne({
        where: { id: bookingId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking) {
        throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
      }

      if (
        !isAdmin &&
        !(await this.partnerOwnsBooking(booking.id, requester.sub, manager))
      ) {
        throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
      }

      const repo = manager.getRepository(PaymentEntity);
      const payment = await repo.findOne({
        where: { id: paymentId, booking_id: booking.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
      }

      if (payment.payment_method.toUpperCase() !== PaymentMethod.CASH) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.invalidMethod'),
        );
      }

      // A repeated confirmation is a safe no-op.
      if (payment.status === PaymentStatus.SUCCESS) {
        return PaymentResponseDto.fromEntity(payment);
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.cannotSucceed', {
            args: { status: payment.status },
          }),
        );
      }

      if (
        booking.status !== BookingStatus.CONFIRMED &&
        booking.status !== BookingStatus.COMPLETED
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.bookingNotConfirmable', {
            args: { status: booking.status },
          }),
        );
      }

      const now = new Date();
      payment.status = PaymentStatus.SUCCESS;
      payment.paid_at = now;
      payment.collected_by_id = requester.sub;
      payment.collected_at = now;
      payment.failed_at = null;

      return PaymentResponseDto.fromEntity(await repo.save(payment));
    });
  }
}
