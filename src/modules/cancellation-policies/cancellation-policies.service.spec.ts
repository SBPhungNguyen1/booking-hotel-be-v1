import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { CancellationPolicyRuleEntity } from '../cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';
import { CancellationPoliciesService } from './cancellation-policies.service.js';
import type { CreateCancellationPolicyDto } from './dto/create-cancellation-policy.dto.js';
import { CancellationPolicyEntity } from './entities/cancellation-policy.entity.js';

const makePolicy = (
  overrides: Partial<CancellationPolicyEntity> = {},
): CancellationPolicyEntity =>
  ({
    id: 'policy-1',
    name: 'Standard',
    description: null,
    is_active: true,
    rules: [
      {
        id: 'rule-2',
        policy_id: 'policy-1',
        hours_before_checkin: 0,
        refund_percentage: '0.00',
        display_order: 2,
      },
      {
        id: 'rule-1',
        policy_id: 'policy-1',
        hours_before_checkin: 48,
        refund_percentage: '100.00',
        display_order: 0,
      },
    ],
    ...overrides,
  }) as CancellationPolicyEntity;

describe('CancellationPoliciesService', () => {
  const i18n = { t: vi.fn((key: string) => key) };

  const policyRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    softDelete: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(),
    },
  };

  const ruleRepo = {
    find: vi.fn(),
  };

  const updateQuery = {
    update: vi.fn(),
    set: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    execute: vi.fn().mockResolvedValue({ affected: 0 }),
  };
  updateQuery.update.mockReturnValue(updateQuery);
  updateQuery.set.mockReturnValue(updateQuery);
  updateQuery.where.mockReturnValue(updateQuery);
  updateQuery.andWhere.mockReturnValue(updateQuery);

  const policyTxRepo = {
    findOne: vi.fn(),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => updateQuery),
  };

  const ruleTxRepo = {
    find: vi.fn(),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(),
    delete: vi.fn(),
    softDelete: vi.fn(),
  };

  let service: CancellationPoliciesService;

  beforeEach(() => {
    vi.clearAllMocks();

    policyRepo.manager.getRepository.mockImplementation((entity: unknown) =>
      entity === CancellationPolicyRuleEntity ? ruleTxRepo : policyTxRepo,
    );
    policyRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: policyRepo.manager.getRepository }),
    );

    service = new CancellationPoliciesService(
      policyRepo as unknown as Repository<CancellationPolicyEntity>,
      ruleRepo as unknown as Repository<CancellationPolicyRuleEntity>,
      i18n as unknown as I18nService,
    );
  });

  it('returns the active policy with rules sorted for display', async () => {
    policyRepo.findOne.mockResolvedValue(makePolicy());

    const result = await service.getActivePolicy();

    expect(policyRepo.findOne).toHaveBeenCalledWith({
      where: { is_active: true },
      relations: { rules: true },
    });
    expect(result.rules.map((rule) => rule.hours_before_checkin)).toEqual([
      48, 0,
    ]);
  });

  it('reports a missing active policy with a 404', async () => {
    policyRepo.findOne.mockResolvedValue(null);

    await expect(service.getActivePolicy()).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('builds a normalized immutable snapshot', async () => {
    policyRepo.findOne.mockResolvedValue(
      makePolicy({
        description: 'Free cancellation',
        rules: [
          {
            id: 'rule-1',
            policy_id: 'policy-1',
            hours_before_checkin: 0,
            refund_percentage: 25,
            display_order: 0,
          } as never,
        ],
      }),
    );

    await expect(service.getActivePolicySnapshot()).resolves.toEqual({
      policyId: 'policy-1',
      name: 'Standard',
      description: 'Free cancellation',
      rules: [
        {
          hoursBeforeCheckin: 0,
          refundPercentage: '25.00',
          displayOrder: 0,
        },
      ],
    });
  });

  it('locks the policy row and loads rules separately inside a transaction', async () => {
    policyTxRepo.findOne.mockResolvedValue(makePolicy({ rules: [] }));
    ruleRepo.find.mockResolvedValue([]);
    const manager = {
      getRepository: policyRepo.manager.getRepository,
    };

    await service.getActivePolicySnapshot(manager as never);

    expect(policyTxRepo.findOne).toHaveBeenCalledWith({
      where: { is_active: true },
      lock: { mode: 'pessimistic_read' },
    });
    expect(ruleTxRepo.find).toHaveBeenCalledWith({
      where: { policy_id: 'policy-1' },
    });
  });

  it('rejects invalid rules before starting a transaction', async () => {
    await expect(
      service.create({
        name: 'Invalid',
        rules: [
          {
            hours_before_checkin: 24,
            refund_percentage: 50,
            display_order: 0,
          },
        ],
      } as CreateCancellationPolicyDto),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(policyRepo.manager.transaction).not.toHaveBeenCalled();
  });

  it('creates an active policy and replaces the active one in one transaction', async () => {
    policyTxRepo.save.mockResolvedValue(makePolicy({ rules: [] }));
    ruleTxRepo.save.mockResolvedValue([]);
    policyRepo.findOne.mockResolvedValue(makePolicy());

    await service.create({
      name: ' New policy ',
      description: '  ',
      is_active: true,
      rules: [
        {
          hours_before_checkin: 0,
          refund_percentage: 100,
          display_order: 0,
        },
      ],
    } as CreateCancellationPolicyDto);

    expect(policyTxRepo.create).toHaveBeenCalledWith({
      name: 'New policy',
      description: null,
      is_active: true,
    });
    expect(ruleTxRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        policy_id: 'policy-1',
        hours_before_checkin: 0,
        refund_percentage: 100,
        display_order: 0,
      }),
    ]);
    expect(policyRepo.findOne).toHaveBeenCalledWith({
      where: { id: 'policy-1' },
      relations: { rules: true },
    });
  });

  it('refuses to delete the active policy', async () => {
    policyTxRepo.findOne.mockResolvedValue(makePolicy());

    await expect(service.remove('policy-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(ruleTxRepo.softDelete).not.toHaveBeenCalled();
    expect(policyTxRepo.softDelete).not.toHaveBeenCalled();
  });

  it('soft deletes an inactive policy and its rules', async () => {
    policyTxRepo.findOne.mockResolvedValue(makePolicy({ is_active: false }));
    ruleTxRepo.softDelete.mockResolvedValue({ affected: 2 });
    policyTxRepo.softDelete.mockResolvedValue({ affected: 1 });

    await expect(service.remove('policy-1')).resolves.toBeNull();

    expect(ruleTxRepo.softDelete).toHaveBeenCalledWith({
      policy_id: 'policy-1',
    });
    expect(policyTxRepo.softDelete).toHaveBeenCalledWith('policy-1');
  });
});
