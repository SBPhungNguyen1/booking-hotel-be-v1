import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { EntityManager, SelectQueryBuilder } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import {
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/payment.enum.js';
import {
  REFUND_RESERVED_STATUSES,
  RefundStatus,
} from '../../common/enums/refund.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import {
  formatMoney,
  moneyEquals,
  parseMoneyToMinor,
} from '../../common/utils/money.util.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import {
  applyRefundPercentage,
  isCancellationPolicySnapshot,
  resolveRefundPercentage,
} from '../cancellation-policies/cancellation-policy.util.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { PaymentProviderRegistry } from '../payments/providers/payment-provider.registry.js';
import type {
  ProviderRefundContext,
  ProviderRefundResult,
  RefundPaymentProvider,
  VerifiedRefundResult,
} from '../payments/providers/payment-provider.types.js';
import { QueryRefundDto } from './dto/query-refund.dto.js';
import { RefundResponseDto } from './dto/refund-response.dto.js';
import { RefundEntity } from './entities/refund.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

export interface CancellationRefundResult {
  refundIds: string[];
  refundableAmount: string;
  cancellationFee: string;
}

interface PaymentAvailability {
  payment: PaymentEntity;
  availableMinor: bigint;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @InjectRepository(RefundEntity)
    private readonly refundRepo: Repository<RefundEntity>,

    @InjectRepository(PaymentEntity)
    private readonly paymentRepo: Repository<PaymentEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    @InjectRepository(BookingItemEntity)
    private readonly bookingItemRepo: Repository<BookingItemEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    private readonly providers: PaymentProviderRegistry,
    private readonly i18n: I18nService,
  ) {}

  // ---------------------------------------------------------------------------
  // Authorization
  // ---------------------------------------------------------------------------

  private isAdmin(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.ADMIN) ?? false;
  }

  private isPartner(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.PARTNER) ?? false;
  }

  private assertAdminRole(requester: Requester): void {
    if (!this.isAdmin(requester)) {
      throw new ForbiddenException(
        this.i18n.t('errors.refund.adminRequiresAdmin'),
      );
    }
  }

  private async partnerOwnsBooking(
    bookingId: string,
    userId: string,
  ): Promise<boolean> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      return false;
    }

    return this.bookingItemRepo
      .createQueryBuilder('item')
      .innerJoin('item.room_type', 'room')
      .innerJoin('room.hotel', 'hotel')
      .where('item.booking_id = :bookingId', { bookingId })
      .andWhere('hotel.partner_id = :partnerId', { partnerId: partner.id })
      .getExists();
  }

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

  private async assertRefundAccess(
    refund: RefundEntity,
    requester: Requester,
  ): Promise<void> {
    if (this.isAdmin(requester)) {
      return;
    }

    const payment =
      refund.payment ??
      (await this.paymentRepo.findOne({ where: { id: refund.payment_id } }));

    if (!payment) {
      throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
    }

    const booking = await this.bookingRepo.findOne({
      where: { id: payment.booking_id },
      select: { id: true, customer_id: true },
    });

    if (!booking) {
      throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
    }

    try {
      await this.assertBookingAccess(booking, requester);
    } catch {
      throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
    }
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  private async loadRefund(id: string): Promise<RefundEntity> {
    const refund = await this.refundRepo.findOne({
      where: { id },
      relations: { payment: true },
    });

    if (!refund) {
      throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
    }

    return refund;
  }

  private applyRefundFilters(
    qb: SelectQueryBuilder<RefundEntity>,
    query: QueryRefundDto,
  ): void {
    if (query.status) {
      qb.andWhere('refund.status = :status', { status: query.status });
    }

    if (query.payment_id) {
      qb.andWhere('refund.payment_id = :payment_id', {
        payment_id: query.payment_id,
      });
    }

    if (query.booking_id) {
      qb.andWhere('payment.booking_id = :booking_id', {
        booking_id: query.booking_id,
      });
    }
  }

  async findAll(
    query: QueryRefundDto,
    requester: Requester,
  ): Promise<PaginationResult<RefundResponseDto>> {
    this.assertAdminRole(requester);

    const page = Number(query.page);
    const limit = Number(query.limit);

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.invalidPagination'),
      );
    }

    if (limit !== -1 && (!Number.isInteger(limit) || limit < 1)) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.invalidPagination'),
      );
    }

    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoinAndSelect('refund.payment', 'payment')
      .orderBy('refund.created_at', 'DESC');

    this.applyRefundFilters(qb, query);

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items: items.map((refund) => RefundResponseDto.fromEntity(refund)),
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((refund) => RefundResponseDto.fromEntity(refund)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findForBooking(
    bookingId: string,
    requester: Requester,
  ): Promise<RefundResponseDto[]> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { id: true, customer_id: true },
    });

    if (!booking) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }

    await this.assertBookingAccess(booking, requester);

    const refunds = await this.refundRepo
      .createQueryBuilder('refund')
      .innerJoinAndSelect('refund.payment', 'payment')
      .where('payment.booking_id = :bookingId', { bookingId })
      .orderBy('refund.created_at', 'DESC')
      .getMany();

    return refunds.map((refund) => RefundResponseDto.fromEntity(refund));
  }

  async findOne(id: string, requester: Requester): Promise<RefundResponseDto> {
    const refund = await this.loadRefund(id);
    await this.assertRefundAccess(refund, requester);

    return RefundResponseDto.fromEntity(refund);
  }

  // ---------------------------------------------------------------------------
  // Refund creation
  // ---------------------------------------------------------------------------

  private sortPayments(payments: PaymentEntity[]): PaymentEntity[] {
    return [...payments].sort(
      (left, right) =>
        (left.paid_at?.getTime() ?? 0) - (right.paid_at?.getTime() ?? 0) ||
        left.created_at.getTime() - right.created_at.getTime() ||
        left.id.localeCompare(right.id),
    );
  }

  private async reservedByPayment(
    manager: EntityManager,
    paymentIds: string[],
  ): Promise<Map<string, bigint>> {
    const reserved = new Map<string, bigint>();

    if (paymentIds.length === 0) {
      return reserved;
    }

    const refunds = await manager.getRepository(RefundEntity).find({
      where: {
        payment_id: In(paymentIds),
        status: In([...REFUND_RESERVED_STATUSES]),
      },
      select: { payment_id: true, amount: true },
    });

    for (const refund of refunds) {
      reserved.set(
        refund.payment_id,
        (reserved.get(refund.payment_id) ?? 0n) +
          parseMoneyToMinor(refund.amount),
      );
    }

    return reserved;
  }

  /**
   * Creates the refund rows for a cancellation. The calculation always starts
   * from payments that actually succeeded and subtracts refunds that are
   * pending, processing or already succeeded, so the same money can never be
   * reserved twice. The caller owns the transaction, including the booking
   * row lock.
   */
  async createCancellationRefunds(
    manager: EntityManager,
    booking: BookingEntity,
    reason: string,
    hoursBeforeCheckin: number,
  ): Promise<CancellationRefundResult> {
    // Lock every captured payment row before reserving money from it, so a
    // concurrent late-payment refund or admin operation cannot reserve the
    // same amount twice.
    const payments = this.sortPayments(
      await manager.getRepository(PaymentEntity).find({
        where: {
          booking_id: booking.id,
          status: PaymentStatus.SUCCESS,
        },
        lock: { mode: 'pessimistic_write' },
      }),
    );

    if (payments.length === 0) {
      return {
        refundIds: [],
        refundableAmount: '0.00',
        cancellationFee: '0.00',
      };
    }

    const snapshot = booking.cancellation_policy_snapshot;

    if (!isCancellationPolicySnapshot(snapshot)) {
      // Legacy bookings were created before policy snapshots existed. Without
      // the snapshot there is no safe basis for a refund, so a paid legacy
      // booking must not be cancelled silently.
      throw new BadRequestException(
        this.i18n.t('errors.refund.missingCancellationSnapshot'),
      );
    }

    const percentage = resolveRefundPercentage(
      snapshot,
      Math.max(0, hoursBeforeCheckin),
    );

    if (percentage === null) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.invalidCancellationSnapshot'),
      );
    }

    const reserved = await this.reservedByPayment(
      manager,
      payments.map((payment) => payment.id),
    );

    const available: PaymentAvailability[] = payments.map((payment) => {
      const captured = parseMoneyToMinor(payment.amount);
      const alreadyReserved = reserved.get(payment.id) ?? 0n;
      const remaining = captured - alreadyReserved;

      return {
        payment,
        availableMinor: remaining > 0n ? remaining : 0n,
      };
    });

    const totalAvailable = available.reduce(
      (total, entry) => total + entry.availableMinor,
      0n,
    );
    const totalRefundable = parseMoneyToMinor(
      applyRefundPercentage(formatMoney(totalAvailable), percentage),
    );

    if (totalRefundable === 0n || totalAvailable === 0n) {
      return {
        refundIds: [],
        refundableAmount: '0.00',
        cancellationFee: formatMoney(totalAvailable),
      };
    }

    const refundRepo = manager.getRepository(RefundEntity);
    const candidates = available.filter((entry) => entry.availableMinor > 0n);
    const now = new Date();
    let remainingToAllocate = totalRefundable;
    const refundIds: string[] = [];

    for (const [index, entry] of candidates.entries()) {
      const isLast = index === candidates.length - 1;
      const share = isLast
        ? remainingToAllocate
        : (totalRefundable * entry.availableMinor) / totalAvailable;

      if (share <= 0n) {
        continue;
      }

      const saved = await refundRepo.save(
        refundRepo.create({
          payment_id: entry.payment.id,
          amount: formatMoney(share),
          currency: entry.payment.currency.toUpperCase(),
          status: RefundStatus.PENDING,
          reason,
          provider_refund_id: null,
          // Stable across a transaction retry, so the provider idempotency
          // value never changes for the same cancellation refund.
          idempotency_key: `cancellation:${booking.id}:${entry.payment.id}`,
          failure_reason: null,
          requested_at: now,
          processed_at: null,
          failed_at: null,
          processed_by_id: null,
        }),
      );

      refundIds.push(saved.id);
      remainingToAllocate -= share;
    }

    return {
      refundIds,
      refundableAmount: formatMoney(totalRefundable),
      cancellationFee: formatMoney(totalAvailable - totalRefundable),
    };
  }

  /**
   * A provider can capture a payment after the booking was cancelled, expired
   * or completed. That captured money has no corresponding stay, so it is
   * refunded in full. The stable key makes repeated callbacks idempotent.
   */
  async createLatePaymentRefund(
    paymentId: string,
    reason: string,
  ): Promise<RefundEntity | null> {
    return this.refundRepo.manager.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(PaymentEntity);
      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment || payment.status !== PaymentStatus.SUCCESS) {
        return null;
      }

      const refundRepo = manager.getRepository(RefundEntity);
      const idempotencyKey = `late:${payment.id}`;
      const existing = await refundRepo.findOne({
        where: { idempotency_key: idempotencyKey },
      });

      if (existing) {
        return existing;
      }

      const reserved = await this.reservedByPayment(manager, [payment.id]);
      const available =
        parseMoneyToMinor(payment.amount) - (reserved.get(payment.id) ?? 0n);

      if (available <= 0n) {
        return null;
      }

      return refundRepo.save(
        refundRepo.create({
          payment_id: payment.id,
          amount: formatMoney(available),
          currency: payment.currency.toUpperCase(),
          status: RefundStatus.PENDING,
          reason,
          provider_refund_id: null,
          idempotency_key: idempotencyKey,
          failure_reason: null,
          requested_at: new Date(),
          processed_at: null,
          failed_at: null,
          processed_by_id: null,
        }),
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Refund processing
  // ---------------------------------------------------------------------------

  private methodOf(payment: PaymentEntity): PaymentMethod | null {
    const raw = (
      payment.provider ??
      payment.payment_method ??
      ''
    ).toUpperCase();

    return Object.values(PaymentMethod).includes(raw as PaymentMethod)
      ? (raw as PaymentMethod)
      : null;
  }

  private isOnlineMethod(method: PaymentMethod | null): boolean {
    return method === PaymentMethod.STRIPE || method === PaymentMethod.MOMO;
  }

  private contextFor(
    refund: RefundEntity,
    payment: PaymentEntity,
  ): ProviderRefundContext {
    return {
      refundId: refund.id,
      idempotencyKey: refund.idempotency_key,
      paymentId: payment.id,
      providerReference: payment.provider_reference,
      transactionReference: payment.transaction_reference,
      providerRefundId: refund.provider_refund_id,
      amount: refund.amount,
      currency: refund.currency,
      reason: refund.reason,
    };
  }

  private async persistAttemptError(
    refundId: string,
    message: string,
    definitive: boolean,
  ): Promise<RefundEntity | null> {
    return this.refundRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RefundEntity);
      const refund = await repo.findOne({
        where: { id: refundId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund || refund.status === RefundStatus.SUCCEEDED) {
        return refund;
      }

      refund.failure_reason = message.slice(0, 1000);

      if (definitive) {
        refund.status = RefundStatus.FAILED;
        refund.failed_at = new Date();
      } else {
        // A network error, timeout or provider 5xx leaves the outcome unknown.
        // Keeping PROCESSING prevents a blind retry from refunding twice.
        refund.status = RefundStatus.PROCESSING;
      }

      return repo.save(refund);
    });
  }

  private async persistProviderResult(
    refundId: string,
    result: ProviderRefundResult,
  ): Promise<RefundEntity | null> {
    return this.refundRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RefundEntity);
      const refund = await repo.findOne({
        where: { id: refundId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund) {
        throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
      }

      // A provider event arriving late must never undo a confirmed success.
      if (refund.status === RefundStatus.SUCCEEDED) {
        return refund;
      }

      if (result.providerRefundId) {
        refund.provider_refund_id = result.providerRefundId;
      }

      if (result.status === 'SUCCEEDED') {
        refund.status = RefundStatus.SUCCEEDED;
        refund.processed_at = new Date();
        refund.failed_at = null;
        refund.failure_reason = null;
      } else if (result.status === 'FAILED') {
        refund.status = RefundStatus.FAILED;
        refund.failed_at = new Date();
        refund.failure_reason = result.failureReason?.slice(0, 1000) ?? null;
      } else {
        refund.status = RefundStatus.PROCESSING;
        refund.failure_reason = result.failureReason?.slice(0, 1000) ?? null;
      }

      // Payment and refund have independent lifecycles: a successful refund
      // never rewrites PAYMENTS.status.
      return repo.save(refund);
    });
  }

  /**
   * Sends one PENDING refund to its provider. The provider call happens after
   * the short reservation transaction commits; the result is persisted in a
   * second short transaction. A PROCESSING refund is never sent again because
   * that could refund twice.
   */
  async processRefund(id: string): Promise<RefundEntity | null> {
    const prepared = await this.refundRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(RefundEntity);
        const refund = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!refund) {
          throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
        }

        if (
          refund.status === RefundStatus.SUCCEEDED ||
          refund.status === RefundStatus.FAILED ||
          refund.status === RefundStatus.PROCESSING
        ) {
          return { refund, provider: null, payment: null };
        }

        const payment = await manager.getRepository(PaymentEntity).findOne({
          where: { id: refund.payment_id },
        });

        if (!payment) {
          throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
        }

        const method = this.methodOf(payment);

        if (!this.isOnlineMethod(method)) {
          // CASH is paid out manually by an administrator. MOCK is a
          // development-only method and is never sent to a gateway.
          return { refund, provider: null, payment };
        }

        let provider: RefundPaymentProvider;

        try {
          provider = this.providers.getRefundProvider(method!);
        } catch (error) {
          this.logger.warn(
            `Refund ${refund.id} is waiting because ${method} is unavailable: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
          );

          return { refund, provider: null, payment };
        }

        refund.status = RefundStatus.PROCESSING;
        refund.requested_at = refund.requested_at ?? new Date();
        refund.failure_reason = null;

        return {
          refund: await repo.save(refund),
          provider,
          payment,
        };
      },
    );

    if (!prepared.provider || !prepared.payment) {
      return prepared.refund;
    }

    let result: ProviderRefundResult;

    try {
      result = await prepared.provider.refund(
        this.contextFor(prepared.refund, prepared.payment),
      );
    } catch (error) {
      const definitive = error instanceof BadRequestException;
      const message =
        error instanceof Error ? error.message : 'Refund request failed';

      this.logger.error(
        `Refund ${prepared.refund.id} failed to reach the provider: ${message}`,
      );

      return this.persistAttemptError(prepared.refund.id, message, definitive);
    }

    return this.persistProviderResult(prepared.refund.id, result);
  }

  /**
   * Processes refunds after the caller's cancellation transaction committed.
   * A provider failure never rolls back a cancellation that is already
   * persisted; each refund keeps its own lifecycle instead.
   */
  async processRefunds(refundIds: string[]): Promise<void> {
    for (const refundId of refundIds) {
      try {
        await this.processRefund(refundId);
      } catch (error) {
        this.logger.error(
          `Could not process refund ${refundId}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  private async findRefundForProviderEvent(
    result: VerifiedRefundResult,
  ): Promise<RefundEntity | null> {
    if (result.refundId && UUID_PATTERN.test(result.refundId)) {
      const byId = await this.refundRepo.findOne({
        where: { id: result.refundId },
      });

      if (byId) {
        return byId;
      }
    }

    if (result.providerRefundId) {
      return this.refundRepo.findOne({
        where: { provider_refund_id: result.providerRefundId },
      });
    }

    return null;
  }

  /**
   * Applies a signature-verified provider refund event. The refund is matched
   * by our own id carried in metadata or by the provider refund id, then the
   * amount and currency are checked before any state changes.
   */
  async applyProviderRefundEvent(
    result: VerifiedRefundResult,
  ): Promise<RefundEntity | null> {
    const refund = await this.findRefundForProviderEvent(result);

    if (!refund) {
      this.logger.warn(
        `Ignoring refund event for unknown provider refund ${result.providerRefundId}`,
      );
      return null;
    }

    if (!moneyEquals(result.amount, refund.amount)) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.amountMismatch'),
      );
    }

    if (
      result.currency &&
      result.currency.toUpperCase() !== refund.currency.toUpperCase()
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.currencyMismatch'),
      );
    }

    return this.persistProviderResult(refund.id, result);
  }

  async refreshRefund(
    id: string,
    requester: Requester,
  ): Promise<RefundResponseDto> {
    this.assertAdminRole(requester);
    const refund = await this.loadRefund(id);

    if (!refund.payment) {
      throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
    }

    const method = this.methodOf(refund.payment);

    if (!this.isOnlineMethod(method)) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.manualRefundOnly'),
      );
    }

    if (refund.status === RefundStatus.SUCCEEDED) {
      return RefundResponseDto.fromEntity(refund);
    }

    if (refund.status === RefundStatus.PENDING) {
      await this.processRefund(refund.id);

      return RefundResponseDto.fromEntity(await this.loadRefund(id));
    }

    if (refund.status === RefundStatus.FAILED) {
      return RefundResponseDto.fromEntity(refund);
    }

    const provider = this.providers.getRefundProvider(method!);

    if (!provider.queryRefund) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.providerQueryUnsupported'),
      );
    }

    let result: ProviderRefundResult;

    try {
      result = await provider.queryRefund(
        this.contextFor(refund, refund.payment),
      );
    } catch (error) {
      this.logger.error(
        `Refund query ${refund.id} failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw new BadRequestException(this.i18n.t('errors.refund.providerError'));
    }

    await this.persistProviderResult(refund.id, result);

    return RefundResponseDto.fromEntity(await this.loadRefund(id));
  }

  /**
   * Retries a refund whose previous attempt failed definitively, or a refund
   * that is still pending. A PROCESSING refund is never retried because its
   * outcome is unknown; that would risk refunding twice. The retry gets a new
   * idempotency key so the provider treats it as a fresh, safe attempt.
   */
  async retryRefund(
    id: string,
    requester: Requester,
  ): Promise<RefundResponseDto> {
    this.assertAdminRole(requester);

    await this.refundRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RefundEntity);
      const refund = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund) {
        throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
      }

      if (
        refund.status === RefundStatus.SUCCEEDED ||
        refund.status === RefundStatus.PROCESSING
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.refund.retryNotAllowed', {
            args: { status: refund.status },
          }),
        );
      }

      refund.status = RefundStatus.PENDING;
      refund.failure_reason = null;
      refund.failed_at = null;
      refund.provider_refund_id = null;
      refund.requested_at = new Date();
      refund.idempotency_key = `${refund.id}:retry:${Date.now()}`;

      await repo.save(refund);
    });

    await this.processRefund(id);

    return RefundResponseDto.fromEntity(await this.loadRefund(id));
  }

  /**
   * Confirms a CASH refund after the administrator has paid the customer out.
   * Only CASH refunds are manual; online refunds are confirmed by the provider
   * response or webhook.
   */
  async confirmManualRefund(
    id: string,
    requester: Requester,
    manualReference?: string,
  ): Promise<RefundResponseDto> {
    this.assertAdminRole(requester);

    await this.refundRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RefundEntity);
      const refund = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund) {
        throw new NotFoundException(this.i18n.t('errors.refund.notFound'));
      }

      const paymentRepo = manager.getRepository(PaymentEntity);
      const payment = await paymentRepo.findOne({
        where: { id: refund.payment_id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException(this.i18n.t('errors.payment.notFound'));
      }

      if (payment.payment_method.toUpperCase() !== PaymentMethod.CASH) {
        throw new BadRequestException(
          this.i18n.t('errors.refund.manualRefundOnly'),
        );
      }

      if (refund.status === RefundStatus.SUCCEEDED) {
        return;
      }

      if (refund.status !== RefundStatus.PENDING) {
        throw new BadRequestException(
          this.i18n.t('errors.refund.cannotConfirm', {
            args: { status: refund.status },
          }),
        );
      }

      refund.status = RefundStatus.SUCCEEDED;
      refund.processed_at = new Date();
      refund.failed_at = null;
      refund.failure_reason = null;
      refund.processed_by_id = requester.sub;

      const reference = manualReference?.trim();

      if (reference) {
        refund.provider_refund_id = reference;
      }

      await repo.save(refund);
    });

    return RefundResponseDto.fromEntity(await this.loadRefund(id));
  }
}
