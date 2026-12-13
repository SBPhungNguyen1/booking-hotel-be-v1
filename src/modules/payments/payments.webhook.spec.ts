import { BadRequestException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import {
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/payment.enum.js';
import type { BookingsService } from '../bookings/bookings.service.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { PaymentProviderRegistry } from './providers/payment-provider.registry.js';
import type { VerifiedPaymentResult } from './providers/payment-provider.types.js';
import { PaymentsService } from './payments.service.js';
import type { PaymentEntity } from './entities/payment.entity.js';

const makeBooking = (overrides: Partial<BookingEntity> = {}): BookingEntity =>
  ({
    id: 'booking-1',
    customer_id: 'customer-1',
    status: BookingStatus.PENDING,
    total_amount: '100.00',
    currency: 'VND',
    expires_at: null,
    ...overrides,
  }) as BookingEntity;

const makePayment = (overrides: Partial<PaymentEntity> = {}): PaymentEntity =>
  ({
    id: 'payment-1',
    booking_id: 'booking-1',
    amount: '100.00',
    currency: 'VND',
    payment_method: PaymentMethod.STRIPE,
    provider: PaymentMethod.STRIPE,
    provider_reference: 'cs_test_1',
    status: PaymentStatus.PENDING,
    transaction_reference: null,
    paid_at: null,
    failed_at: null,
    failure_reason: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as PaymentEntity;

const verified = (
  overrides: Partial<VerifiedPaymentResult> = {},
): VerifiedPaymentResult => ({
  providerReference: 'cs_test_1',
  transactionReference: 'pi_1',
  amount: '100.00',
  currency: 'VND',
  status: 'SUCCESS',
  paidAt: new Date('2026-01-02T00:00:00.000Z'),
  failureReason: null,
  eventId: 'evt_1',
  internalPaymentId: null,
  ...overrides,
});

describe('PaymentsService Stripe webhook callback', () => {
  const paymentRepo = {
    findOne: vi.fn(),
    update: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(),
    },
  };
  const bookingRepo = { findOne: vi.fn() };
  const bookingsService = { applyStatusTransition: vi.fn() };
  const i18n = { t: vi.fn((key: string) => key) };

  const paymentTxRepo = {
    findOne: vi.fn(),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(async (value: unknown) => value),
  };
  const bookingTxRepo = {
    findOne: vi.fn(),
  };

  const provider = {
    method: PaymentMethod.STRIPE,
    isConfigured: () => true,
    createSession: vi.fn(),
    verifyWebhook: vi.fn(),
  };

  const providers = {
    get: vi.fn(() => provider),
    getOnlineProvider: vi.fn(() => provider),
  };

  let service: PaymentsService;

  const call = () =>
    service.handleProviderCallback(
      PaymentMethod.STRIPE,
      Buffer.from('{}'),
      { 'stripe-signature': 't=1,v1=abc' },
    );

  beforeEach(() => {
    vi.clearAllMocks();

    paymentRepo.manager.getRepository.mockImplementation(
      (entity: { name?: string }) =>
        entity?.name === 'BookingEntity' ? bookingTxRepo : paymentTxRepo,
    );
    paymentRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: paymentRepo.manager.getRepository }),
    );

    paymentTxRepo.findOne.mockResolvedValue(null);
    bookingTxRepo.findOne.mockResolvedValue(null);
    bookingRepo.findOne.mockResolvedValue(null);
    paymentRepo.findOne.mockResolvedValue(null);
    provider.verifyWebhook.mockReturnValue(verified());

    service = new PaymentsService(
      paymentRepo as unknown as Repository<PaymentEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      bookingsService as unknown as BookingsService,
      i18n as unknown as I18nService,
      providers as unknown as PaymentProviderRegistry,
    );
  });

  it('confirms a pending payment for a verified paid session', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentTxRepo.findOne.mockResolvedValue(makePayment());
    bookingTxRepo.findOne.mockResolvedValue(makeBooking());

    const result = await call();

    expect(result).toEqual({
      received: true,
      outcome: 'PROCESSED',
      payment_id: 'payment-1',
    });
    expect(bookingsService.applyStatusTransition).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'booking-1' }),
      BookingStatus.CONFIRMED,
      null,
      expect.any(String),
    );
    expect(paymentTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: PaymentStatus.SUCCESS }),
    );
  });

  it('rejects a webhook whose signature the provider does not accept', async () => {
    provider.verifyWebhook.mockImplementation(() => {
      throw new BadRequestException('errors.payment.invalidSignature');
    });

    await expect(call()).rejects.toBeInstanceOf(BadRequestException);
    expect(paymentRepo.findOne).not.toHaveBeenCalled();
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
  });

  it('ignores a verified event that does not affect payments', async () => {
    provider.verifyWebhook.mockReturnValue(verified({ status: 'IGNORED' }));

    await expect(call()).resolves.toEqual({
      received: true,
      outcome: 'IGNORED',
    });
    expect(paymentRepo.findOne).not.toHaveBeenCalled();
  });

  it('acknowledges but never confirms an event with an unknown session id', async () => {
    paymentRepo.findOne.mockResolvedValue(null);

    const result = await call();

    expect(result).toEqual({ received: true, outcome: 'UNMATCHED' });
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
    expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
  });

  it('links an attempt whose provider reference was never stored', async () => {
    const stored = makePayment({ provider_reference: null });

    paymentRepo.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(stored);
    paymentTxRepo.findOne.mockResolvedValue(stored);
    bookingTxRepo.findOne.mockResolvedValue(makeBooking());
    provider.verifyWebhook.mockReturnValue(
      verified({ internalPaymentId: 'payment-1' }),
    );

    const result = await service.handleProviderCallback(
      PaymentMethod.STRIPE,
      Buffer.from('{}'),
      { 'stripe-signature': 't=1,v1=abc' },
    );

    expect(paymentRepo.update).toHaveBeenCalledWith('payment-1', {
      provider_reference: 'cs_test_1',
    });
    expect(result.outcome).toBe('PROCESSED');
  });

  it('does not use metadata to claim a payment that has another reference', async () => {
    paymentRepo.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makePayment({ provider_reference: 'cs_other' }));
    provider.verifyWebhook.mockReturnValue(
      verified({ internalPaymentId: 'payment-1' }),
    );

    await expect(call()).resolves.toEqual({
      received: true,
      outcome: 'UNMATCHED',
    });
    expect(paymentRepo.update).not.toHaveBeenCalled();
  });

  it('rejects an amount that differs from the stored payment', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    provider.verifyWebhook.mockReturnValue(verified({ amount: '99.00' }));

    await expect(call()).rejects.toBeInstanceOf(BadRequestException);
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
  });

  it('rejects a currency that differs from the stored payment', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    provider.verifyWebhook.mockReturnValue(verified({ currency: 'USD' }));

    await expect(call()).rejects.toBeInstanceOf(BadRequestException);
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
  });

  it('rejects an event for a payment of another method', async () => {
    paymentRepo.findOne.mockResolvedValue(
      makePayment({ payment_method: PaymentMethod.MOMO }),
    );

    await expect(call()).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks an expired checkout session as failed without touching the booking', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentTxRepo.findOne.mockResolvedValue(makePayment());
    provider.verifyWebhook.mockReturnValue(
      verified({
        status: 'FAILED',
        paidAt: null,
        failureReason: 'checkout.session.expired',
      }),
    );

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: PaymentStatus.FAILED }),
    );
    expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
  });

  it('confirms a late async payment success', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentTxRepo.findOne.mockResolvedValue(makePayment());
    bookingTxRepo.findOne.mockResolvedValue(makeBooking());

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: PaymentStatus.SUCCESS,
        transaction_reference: 'pi_1',
      }),
    );
  });

  it('marks an async payment failure as failed', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentTxRepo.findOne.mockResolvedValue(makePayment());
    provider.verifyWebhook.mockReturnValue(
      verified({
        status: 'FAILED',
        paidAt: null,
        failureReason: 'checkout.session.async_payment_failed',
      }),
    );

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: PaymentStatus.FAILED }),
    );
  });

  it('is idempotent for a duplicate delivery of the same event', async () => {
    const succeeded = makePayment({ status: PaymentStatus.SUCCESS });
    paymentRepo.findOne.mockResolvedValue(succeeded);
    paymentTxRepo.findOne.mockResolvedValue(succeeded);

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
    expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
  });

  it('acknowledges a failure event that arrives after the payment succeeded', async () => {
    const succeeded = makePayment({ status: PaymentStatus.SUCCESS });
    paymentRepo.findOne.mockResolvedValue(succeeded);
    paymentTxRepo.findOne.mockResolvedValue(succeeded);
    provider.verifyWebhook.mockReturnValue(
      verified({
        status: 'FAILED',
        paidAt: null,
        failureReason: 'checkout.session.expired',
      }),
    );

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).not.toHaveBeenCalled();
  });

  it('records and refunds a success that arrives after the booking was cancelled', async () => {
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentTxRepo.findOne.mockResolvedValue(makePayment());
    bookingTxRepo.findOne.mockResolvedValue(
      makeBooking({ status: BookingStatus.CANCELLED }),
    );
    bookingRepo.findOne.mockResolvedValue(
      makeBooking({ status: BookingStatus.CANCELLED }),
    );

    const result = await call();

    expect(result.outcome).toBe('PROCESSED');
    expect(paymentTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: PaymentStatus.SUCCESS,
        failure_reason: expect.stringContaining('refund'),
      }),
    );
    expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
  });
});
