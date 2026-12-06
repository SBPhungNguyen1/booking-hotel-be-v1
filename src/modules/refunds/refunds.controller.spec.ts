import { Test, TestingModule } from '@nestjs/testing';

import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';

describe('RefundsController', () => {
  let controller: RefundsController;

  const refundsService = {
    findAll: vi.fn(),
    findForBooking: vi.fn(),
    findOne: vi.fn(),
    confirmManualRefund: vi.fn(),
    refreshRefund: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RefundsController],
      providers: [{ provide: RefundsService, useValue: refundsService }],
    }).compile();

    controller = module.get<RefundsController>(RefundsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates a manual confirmation to the service with the requester', async () => {
    const user = { sub: 'admin-1', roles: ['ADMIN'] };
    refundsService.confirmManualRefund.mockResolvedValue({ id: 'refund-1' });

    const result = await controller.confirm(
      'refund-1',
      { manual_reference: 'CASH-1' },
      { user } as never,
    );

    expect(refundsService.confirmManualRefund).toHaveBeenCalledWith(
      'refund-1',
      user,
      'CASH-1',
    );
    expect(result).toEqual({ id: 'refund-1' });
  });
});
