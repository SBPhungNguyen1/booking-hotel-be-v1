import {
  BadRequestException,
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
import type { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentsService } from './payments.service.js';
import type { PaymentEntity } from './entities/payment.entity.js';

const makeBooking = (
  overrides: Partial<BookingEntity> = {},
): BookingEntity =>
  ({
    id: 'booking-1',
    customer_id: 'customer-1',
    status: BookingStatus.CONFIRMED,
    total_amount: '100.00',
    currency: 'VND',
    ...overrides,
  }) as BookingEntity;

const makePayment = (
  overrides: Partial<PaymentEntity> = {},
): PaymentEntity =>
  ({
    id: 'payment-1',
    booking_id: 'booking-1',
    amount: '100.00',
    currency: 'VND',
    payment_method: PaymentMethod.CASH,
    status: PaymentStatus.PENDING,
    transaction_reference: null,
    paid_at: null,
    failed_at: null,
    failure_reason: null,
    collected_by_id: null,
    collected_at: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as PaymentEntity;

describe('PaymentsService cash collection', () => {
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const partner = { sub: 'partner-user-1', roles: [RoleEnum.PARTNER] };

  const itemQuery = {
    innerJoin: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    getExists: vi.fn(),
  };

  const bookingRepo = { findOne: vi.fn() };
  const paymentRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
    save: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(),
    },
  };
  const partnerRepo = { findOne: vi.fn() };
  const itemRepo = {
    createQueryBuilder: vi.fn(() => itemQuery),
  };

  const i18n = { t: (key: string) => key };

  let service: PaymentsService;

  beforeEach(() => {
    vi.clearAllMocks();

    bookingRepo.findOne.mockResolvedValue(makeBooking());
    paymentRepo.findOne.mockResolvedValue(makePayment());
    paymentRepo.find.mockResolvedValue([makePayment()]);
    paymentRepo.save.mockImplementation(async (value: unknown) => value);

    partnerRepo.findOne.mockResolvedValue({ id: 'partner-1' });

    for (const method of Object.values(itemQuery)) {
      method.mockReturnValue(itemQuery);
    }
    itemQuery.getExists.mockResolvedValue(true);

    paymentRepo.manager.getRepository.mockImplementation(
      (entity: { name?: string }) => {
        switch (entity?.name) {
          case 'BookingEntity':
            return bookingRepo;
          case 'PartnerEntity':
            return partnerRepo;
          case 'BookingItemEntity':
            return itemRepo;
          default:
            return paymentRepo;
        }
      },
    );
    paymentRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: paymentRepo.manager.getRepository }),
    );

    service = new PaymentsService(
      paymentRepo as unknown as Repository<PaymentEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      {} as BookingsService,
      i18n as unknown as I18nService,
      undefined,
      partnerRepo as unknown as Repository<PartnerEntity>,
    );
  });

  it('lets a partner read payments of a booking it owns', async () => {
    const result = await service.findForBooking('booking-1', partner);

    expect(result).toHaveLength(1);
    expect(paymentRepo.find).toHaveBeenCalledWith({
      where: { booking_id: 'booking-1' },
      order: { created_at: 'DESC' },
    });
  });

  it('hides the payments of a booking the partner does not own', async () => {
    itemQuery.getExists.mockResolvedValue(false);

    await expect(
      service.findForBooking('booking-1', partner),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(paymentRepo.find).not.toHaveBeenCalled();
  });

  it('forbids a customer from confirming cash collection', async () => {
    await expect(
      service.confirmCashCollection('booking-1', 'payment-1', customer),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(paymentRepo.manager.transaction).not.toHaveBeenCalled();
  });

  it('rejects a partner that does not own the booking hotel', async () => {
    itemQuery.getExists.mockResolvedValue(false);

    await expect(
      service.confirmCashCollection('booking-1', 'payment-1', partner),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(paymentRepo.save).not.toHaveBeenCalled();
  });

  it('records the collecting partner for an owned pending cash payment', async () => {
    const result = await service.confirmCashCollection(
      'booking-1',
      'payment-1',
      partner,
    );

    expect(result.status).toBe(PaymentStatus.SUCCESS);
    expect(result.collected_by_id).toBe('partner-user-1');
    expect(result.collected_at).toBeInstanceOf(Date);
  });

  it('lets an admin collect any eligible cash payment', async () => {
    const result = await service.confirmCashCollection(
      'booking-1',
      'payment-1',
      admin,
    );

    expect(result.status).toBe(PaymentStatus.SUCCESS);
    expect(result.collected_by_id).toBe('admin-1');
  });

  it('never marks an online payment successful through cash collection', async () => {
    paymentRepo.findOne.mockResolvedValue(
      makePayment({ payment_method: PaymentMethod.STRIPE }),
    );

    await expect(
      service.confirmCashCollection('booking-1', 'payment-1', admin),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(paymentRepo.save).not.toHaveBeenCalled();
  });

  it('treats a repeated collection as a safe no-op', async () => {
    paymentRepo.findOne.mockResolvedValue(
      makePayment({ status: PaymentStatus.SUCCESS }),
    );

    const result = await service.confirmCashCollection(
      'booking-1',
      'payment-1',
      admin,
    );

    expect(result.status).toBe(PaymentStatus.SUCCESS);
    expect(paymentRepo.save).not.toHaveBeenCalled();
  });
});
