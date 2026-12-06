import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import type { CancellationPoliciesService } from '../cancellation-policies/cancellation-policies.service.js';
import { CancellationPolicyRulesService } from './cancellation-policy-rules.service.js';
import type { CancellationPolicyRuleEntity } from './entities/cancellation-policy-rule.entity.js';

const makeRule = (
  overrides: Partial<CancellationPolicyRuleEntity> = {},
): CancellationPolicyRuleEntity =>
  ({
    id: 'rule-1',
    policy_id: 'policy-1',
    hours_before_checkin: 0,
    refund_percentage: '100.00',
    display_order: 0,
    ...overrides,
  }) as CancellationPolicyRuleEntity;

describe('CancellationPolicyRulesService', () => {
  const i18n = { t: vi.fn((key: string) => key) };
  const policiesService = { findOne: vi.fn() };
  const ruleRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(async (value: unknown) => value),
    delete: vi.fn(),
  };

  let service: CancellationPolicyRulesService;

  beforeEach(() => {
    vi.clearAllMocks();
    policiesService.findOne.mockResolvedValue({ id: 'policy-1' });

    service = new CancellationPolicyRulesService(
      ruleRepo as unknown as Repository<CancellationPolicyRuleEntity>,
      policiesService as unknown as CancellationPoliciesService,
      i18n as unknown as I18nService,
    );
  });

  it('rejects a new rule when the resulting set has no zero-hour rule', async () => {
    ruleRepo.find.mockResolvedValue([]);

    await expect(
      service.create('policy-1', {
        hours_before_checkin: 24,
        refund_percentage: 50,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(ruleRepo.save).not.toHaveBeenCalled();
  });

  it('adds a rule while keeping the zero-hour catch-all', async () => {
    ruleRepo.find.mockResolvedValue([makeRule()]);

    const result = await service.create('policy-1', {
      hours_before_checkin: 24,
      refund_percentage: 50,
      display_order: 1,
    });

    expect(ruleRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        policy_id: 'policy-1',
        hours_before_checkin: 24,
        refund_percentage: 50,
        display_order: 1,
      }),
    );
    expect(result).toMatchObject({ hours_before_checkin: 24 });
  });

  it('refuses to remove the only zero-hour rule', async () => {
    ruleRepo.findOne.mockResolvedValue(makeRule());
    ruleRepo.find.mockResolvedValue([
      makeRule(),
      makeRule({ id: 'rule-2', hours_before_checkin: 24 }),
    ]);

    await expect(service.remove('policy-1', 'rule-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(ruleRepo.delete).not.toHaveBeenCalled();
  });

  it('removes a non-catch-all rule when the set stays valid', async () => {
    ruleRepo.findOne.mockResolvedValue(
      makeRule({ id: 'rule-2', hours_before_checkin: 24 }),
    );
    ruleRepo.find.mockResolvedValue([
      makeRule(),
      makeRule({ id: 'rule-2', hours_before_checkin: 24 }),
    ]);

    await expect(service.remove('policy-1', 'rule-2')).resolves.toBeNull();
    expect(ruleRepo.delete).toHaveBeenCalledWith('rule-2');
  });

  it('reports a missing rule with a 404', async () => {
    ruleRepo.findOne.mockResolvedValue(null);

    await expect(service.findOne('policy-1', 'rule-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
