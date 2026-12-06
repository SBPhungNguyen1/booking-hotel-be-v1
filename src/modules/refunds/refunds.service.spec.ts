import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';

import { RefundStatus } from '../../common/enums/refund.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundsService } from './refunds.service.js';

const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

function makeRefund(overrides: Record<string, unknown> = {}) {
  return {
    id: 'refund-1',
    payment_id: 'payment-1',
    amount: '100.00',
    currency: 'VND',
    status: RefundStatus.PENDING,
    reason: 'Booking cancelled by customer',
    provider_refund_id: null,
    idempotency_key: 'cancellation:booking-1:payment-1',
    failure_reason: null,
    requested_at: new Date('2026-12-01T00:00:00Z'),
    processed_at: null,
    failed_at: null,
    processed_by_id: null,
    created_at: new Date('2026-12-01T00:00:00Z'),
    updated_at: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

describe('RefundsService', () => {
  const i18n = { t: vi.fn((key: string) => key) };

  const refundRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    manager: { transaction: vi.fn(), getRepository: vi.fn() },
  };
  const paymentRepo = { findOne: vi.fn() };
  const bookingRepo = { findOne: vi.fn() };
  const bookingItemRepo = { createQueryBuilder: vi.fn() };
  const partnerRepo = { findOne: vi.fn() };
  const providers = {
    getRefundProvider: vi.fn(),
  };

  let service: RefundsService;

  beforeEach(() => {
    vi.clearAllMocks();
    refundRepo.findOne.mockResolvedValue(null);
    refundRepo.manager.getRepository.mockImplementation(() => ({
      findOne: vi.fn(),
      save: vi.fn(),
    }));

    service = new RefundsService(
      refundRepo as never,
      paymentRepo as never,
      bookingRepo as never,
      bookingItemRepo as never,
      partnerRepo as never,
      providers as never,
      i18n as unknown as I18nService,
    );
  });

  it('forbids a non-admin from listing refunds', async () => {
    await expect(
      service.findAll({ page: 1, limit: 10 } as never, customer),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('forbids a non-admin from confirming a manual refund', async () => {
    await expect(
      service.confirmManualRefund('refund-1', customer),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(refundRepo.manager.transaction).not.toHaveBeenCalled();
  });

  it('confirms a pending CASH refund and records the admin actor', async () => {
    const refund = makeRefund();
    const succeeded = makeRefund({
      status: RefundStatus.SUCCEEDED,
      processed_at: new Date(),
      processed_by_id: admin.sub,
      provider_refund_id: 'CASH-1',
    });
    const refundTxRepo = {
      findOne: vi.fn().mockResolvedValue(refund),
      save: vi.fn(),
    };
    const paymentTxRepo = {
      findOne: vi.fn().mockResolvedValue({
        id: 'payment-1',
        payment_method: 'CASH',
      }),
    };

    refundRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({
          getRepository: (entity: unknown) =>
            entity === PaymentEntity ? paymentTxRepo : refundTxRepo,
        }),
    );
    refundRepo.findOne.mockResolvedValue(succeeded);

    const result = await service.confirmManualRefund(
      'refund-1',
      admin,
      ' CASH-1 ',
    );

    expect(refundTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: RefundStatus.SUCCEEDED,
        processed_by_id: admin.sub,
        provider_refund_id: 'CASH-1',
      }),
    );
    expect(result.status).toBe(RefundStatus.SUCCEEDED);
    expect(paymentTxRepo.findOne).toHaveBeenCalled();
  });

  it('retries a definitively failed refund with a fresh idempotency key', async () => {
    const failed = makeRefund({
      status: RefundStatus.FAILED,
      failed_at: new Date(),
      failure_reason: 'provider rejected',
      provider_refund_id: 're_failed',
    });
    const refundTxRepo = {
      findOne: vi.fn().mockResolvedValue(failed),
      save: vi.fn(),
    };

    refundRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: () => refundTxRepo }),
    );
    refundRepo.findOne.mockResolvedValue({
      ...failed,
      status: RefundStatus.PENDING,
    });
    const process = vi.spyOn(service, 'processRefund').mockResolvedValue(null);

    await service.retryRefund('refund-1', admin);

    expect(refundTxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: RefundStatus.PENDING,
        provider_refund_id: null,
        failure_reason: null,
        failed_at: null,
      }),
    );
    expect(process).toHaveBeenCalledWith('refund-1');
  });

  it('never retries a refund whose provider outcome is unknown', async () => {
    const processing = makeRefund({ status: RefundStatus.PROCESSING });
    const refundTxRepo = {
      findOne: vi.fn().mockResolvedValue(processing),
      save: vi.fn(),
    };

    refundRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: () => refundTxRepo }),
    );

    await expect(service.retryRefund('refund-1', admin)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(refundTxRepo.save).not.toHaveBeenCalled();
  });

  it('reports a missing refund as not found', async () => {
    await expect(service.findOne('missing', admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
