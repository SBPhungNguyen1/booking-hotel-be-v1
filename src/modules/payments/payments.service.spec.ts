import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { PaymentMethod, PaymentStatus } from '../../common/enums/payment.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { BookingsService } from '../bookings/bookings.service.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PaymentsService } from './payments.service.js';
import type { PaymentEntity } from './entities/payment.entity.js';

const makeBooking = (overrides: Partial<BookingEntity> = {}): BookingEntity =>
  ({
    id: 'booking-1',
    customer_id: 'customer-1',
    status: BookingStatus.PENDING,
    total_amount: '100.00',
    currency: 'VND',
    ...overrides,
  }) as BookingEntity;

const makePayment = (overrides: Partial<PaymentEntity> = {}): PaymentEntity =>
  ({
    id: 'payment-1',
    booking_id: 'booking-1',
    amount: '100.00',
    currency: 'VND',
    payment_method: PaymentMethod.MOCK,
    status: PaymentStatus.PENDING,
    transaction_reference: null,
    paid_at: null,
    failed_at: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as PaymentEntity;

describe('PaymentsService', () => {
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const paymentRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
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

  let service: PaymentsService;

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

    service = new PaymentsService(
      paymentRepo as unknown as Repository<PaymentEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      bookingsService as unknown as BookingsService,
      i18n as unknown as I18nService,
    );
  });

  describe('reads', () => {
    it('hides payments of another customer booking behind a 404', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(
        service.findForBooking('booking-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns payments for the owner', async () => {
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      paymentRepo.find.mockResolvedValue([makePayment()]);

      const result = await service.findForBooking('booking-1', customer);

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe(PaymentStatus.PENDING);
    });

    it('hides another customer payment behind a 404', async () => {
      paymentRepo.findOne.mockResolvedValue(makePayment());
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(
        service.findOne('payment-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets an admin read any payment', async () => {
      paymentRepo.findOne.mockResolvedValue(makePayment());
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(service.findOne('payment-1', admin)).resolves.toMatchObject({
        id: 'payment-1',
      });
    });
  });

  describe('findForBookingAsAdmin', () => {
    it('lists payments of a booking owned by another customer', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );
      paymentRepo.find.mockResolvedValue([
        makePayment(),
        makePayment({ id: 'payment-2' }),
      ]);

      const result = await service.findForBookingAsAdmin('booking-1', admin);

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        id: 'payment-1',
        booking_id: 'booking-1',
        amount: '100.00',
        currency: 'VND',
        status: PaymentStatus.PENDING,
      });
    });

    it('returns an empty list when the booking has no payments', async () => {
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      paymentRepo.find.mockResolvedValue([]);

      await expect(
        service.findForBookingAsAdmin('booking-1', admin),
      ).resolves.toEqual([]);
    });

    it('throws the standard 404 when the booking does not exist', async () => {
      bookingRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findForBookingAsAdmin('missing', admin),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(paymentRepo.find).not.toHaveBeenCalled();
    });

    it('reads only the requested booking, newest first', async () => {
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      paymentRepo.find.mockResolvedValue([]);

      await service.findForBookingAsAdmin('booking-1', admin);

      expect(paymentRepo.find).toHaveBeenCalledWith({
        where: { booking_id: 'booking-1' },
        order: { created_at: 'DESC' },
      });
    });

    it('forbids a non-admin requester', async () => {
      await expect(
        service.findForBookingAsAdmin('booking-1', customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(bookingRepo.findOne).not.toHaveBeenCalled();
      expect(paymentRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('createAttempt', () => {
    it('rejects a booking that is not pending', async () => {
      bookingTxRepo.findOne.mockResolvedValue(
        makeBooking({ status: BookingStatus.CONFIRMED }),
      );

      await expect(
        service.createAttempt('booking-1', {
          payment_method: PaymentMethod.MOCK,
          amount: '100.00',
          currency: 'VND',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an amount that differs from the booking total', async () => {
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());

      await expect(
        service.createAttempt('booking-1', {
          payment_method: PaymentMethod.MOCK,
          amount: '99.99',
          currency: 'VND',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a currency that differs from the booking currency', async () => {
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());

      await expect(
        service.createAttempt('booking-1', {
          payment_method: PaymentMethod.MOCK,
          amount: '100.00',
          currency: 'USD',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a second pending attempt for the same booking', async () => {
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());
      paymentTxRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makePayment());

      await expect(
        service.createAttempt('booking-1', {
          payment_method: PaymentMethod.MOCK,
          amount: '100.00',
          currency: 'VND',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a new attempt when a payment already succeeded', async () => {
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());
      paymentTxRepo.findOne.mockResolvedValueOnce(
        makePayment({ status: PaymentStatus.SUCCESS }),
      );

      await expect(
        service.createAttempt('booking-1', {
          payment_method: PaymentMethod.MOCK,
          amount: '100.00',
          currency: 'VND',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('creates a pending attempt with the server-side amount', async () => {
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());
      paymentTxRepo.findOne.mockResolvedValue(null);

      const result = await service.createAttempt('booking-1', {
        payment_method: PaymentMethod.MOCK,
        amount: '100.00',
        currency: 'VND',
      });

      expect(paymentTxRepo.create).toHaveBeenCalledWith({
        booking_id: 'booking-1',
        amount: '100.00',
        currency: 'VND',
        payment_method: PaymentMethod.MOCK,
        status: PaymentStatus.PENDING,
        transaction_reference: null,
        paid_at: null,
        failed_at: null,
      });
      expect(result.status).toBe(PaymentStatus.PENDING);
    });
  });

  describe('processSuccess', () => {
    it('is idempotent for an already successful payment', async () => {
      paymentTxRepo.findOne.mockResolvedValue(
        makePayment({ status: PaymentStatus.SUCCESS }),
      );

      const result = await service.processSuccess('payment-1', {});

      expect(result.status).toBe(PaymentStatus.SUCCESS);
      expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
      expect(paymentTxRepo.save).not.toHaveBeenCalled();
    });

    it('rejects an amount that does not match the booking', async () => {
      paymentTxRepo.findOne.mockResolvedValue(makePayment());
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());

      await expect(
        service.processSuccess('payment-1', { amount: '99.99' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(paymentTxRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a transaction reference already used elsewhere', async () => {
      paymentTxRepo.findOne
        .mockResolvedValueOnce(makePayment())
        .mockResolvedValueOnce(makePayment({ id: 'payment-2' }));
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());

      await expect(
        service.processSuccess('payment-1', {
          transaction_reference: 'ref-1',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(paymentTxRepo.save).not.toHaveBeenCalled();
    });

    it('confirms a pending booking and records the paid timestamp', async () => {
      paymentTxRepo.findOne.mockResolvedValueOnce(makePayment());
      bookingTxRepo.findOne.mockResolvedValue(makeBooking());
      const paidAt = new Date('2026-01-02T00:00:00.000Z');

      const result = await service.processSuccess('payment-1', {
        transaction_reference: 'ref-1',
        paid_at: paidAt,
      });

      expect(bookingsService.applyStatusTransition).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: 'booking-1' }),
        BookingStatus.CONFIRMED,
        null,
        expect.any(String),
      );
      expect(paymentTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PaymentStatus.SUCCESS,
          transaction_reference: 'ref-1',
          paid_at: paidAt,
          failed_at: null,
        }),
      );
      expect(result.status).toBe(PaymentStatus.SUCCESS);
    });

    it('refuses to confirm a cancelled booking', async () => {
      paymentTxRepo.findOne.mockResolvedValueOnce(makePayment());
      bookingTxRepo.findOne.mockResolvedValue(
        makeBooking({ status: BookingStatus.CANCELLED }),
      );

      await expect(
        service.processSuccess('payment-1', {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(paymentTxRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('processFailure', () => {
    it('marks a pending payment failed without cancelling the booking', async () => {
      paymentTxRepo.findOne.mockResolvedValue(makePayment());

      const result = await service.processFailure('payment-1', {
        transaction_reference: 'ref-1',
      });

      expect(result.status).toBe(PaymentStatus.FAILED);
      expect(paymentTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PaymentStatus.FAILED,
          transaction_reference: 'ref-1',
        }),
      );
      expect(bookingsService.applyStatusTransition).not.toHaveBeenCalled();
    });

    it('refuses to fail a successful payment', async () => {
      paymentTxRepo.findOne.mockResolvedValue(
        makePayment({ status: PaymentStatus.SUCCESS }),
      );

      await expect(
        service.processFailure('payment-1', {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('is idempotent for an already failed payment', async () => {
      paymentTxRepo.findOne.mockResolvedValue(
        makePayment({ status: PaymentStatus.FAILED }),
      );

      const result = await service.processFailure('payment-1', {});

      expect(result.status).toBe(PaymentStatus.FAILED);
      expect(paymentTxRepo.save).not.toHaveBeenCalled();
    });
  });
});
