import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CancellationPoliciesService } from '../cancellation-policies/cancellation-policies.service.js';
import { validateCancellationPolicyRules } from '../cancellation-policies/cancellation-policy.util.js';
import type { CancellationPolicyRuleInput } from '../cancellation-policies/cancellation-policy.types.js';
import { CreateCancellationPolicyRuleDto } from './dto/create-cancellation-policy-rule.dto.js';
import { UpdateCancellationPolicyRuleDto } from './dto/update-cancellation-policy-rule.dto.js';
import { CancellationPolicyRuleEntity } from './entities/cancellation-policy-rule.entity.js';

@Injectable()
export class CancellationPolicyRulesService {
  constructor(
    @InjectRepository(CancellationPolicyRuleEntity)
    private readonly ruleRepo: Repository<CancellationPolicyRuleEntity>,

    private readonly policiesService: CancellationPoliciesService,
    private readonly i18n: I18nService,
  ) {}

  private assertRuleSet(rules: CancellationPolicyRuleInput[]): void {
    const error = validateCancellationPolicyRules(rules);

    if (error) {
      throw new BadRequestException(
        this.i18n.t(`errors.cancellationPolicy.${error}`),
      );
    }
  }

  private async findRules(
    policyId: string,
  ): Promise<CancellationPolicyRuleEntity[]> {
    // Reuses the policy service so a missing or soft-deleted policy is
    // reported consistently across both administrative endpoints.
    await this.policiesService.findOne(policyId);

    const rules = await this.ruleRepo.find({ where: { policy_id: policyId } });

    return rules.sort(
      (left, right) =>
        left.display_order - right.display_order ||
        right.hours_before_checkin - left.hours_before_checkin,
    );
  }

  private toInput(
    rule: CancellationPolicyRuleEntity,
  ): CancellationPolicyRuleInput {
    return {
      hours_before_checkin: rule.hours_before_checkin,
      refund_percentage: rule.refund_percentage,
      display_order: rule.display_order,
    };
  }

  async findAll(policyId: string): Promise<CancellationPolicyRuleEntity[]> {
    return this.findRules(policyId);
  }

  async create(
    policyId: string,
    dto: CreateCancellationPolicyRuleDto,
  ): Promise<CancellationPolicyRuleEntity> {
    const rules = await this.findRules(policyId);
    const next: CancellationPolicyRuleInput[] = [
      ...rules.map((rule) => this.toInput(rule)),
      {
        hours_before_checkin: dto.hours_before_checkin,
        refund_percentage: dto.refund_percentage,
        display_order: dto.display_order,
      },
    ];

    this.assertRuleSet(next);

    return this.ruleRepo.save(
      this.ruleRepo.create({
        policy_id: policyId,
        hours_before_checkin: dto.hours_before_checkin,
        refund_percentage: dto.refund_percentage,
        display_order: dto.display_order ?? rules.length,
      }),
    );
  }

  async findOne(
    policyId: string,
    id: string,
  ): Promise<CancellationPolicyRuleEntity> {
    const rule = await this.ruleRepo.findOne({
      where: { id, policy_id: policyId },
    });

    if (!rule) {
      throw new NotFoundException(
        this.i18n.t('errors.cancellationPolicy.ruleNotFound'),
      );
    }

    return rule;
  }

  async update(
    policyId: string,
    id: string,
    dto: UpdateCancellationPolicyRuleDto,
  ): Promise<CancellationPolicyRuleEntity> {
    const rule = await this.findOne(policyId, id);
    const rules = await this.findRules(policyId);

    const next = rules.map((current) =>
      current.id === rule.id
        ? {
            hours_before_checkin:
              dto.hours_before_checkin ?? current.hours_before_checkin,
            refund_percentage:
              dto.refund_percentage ?? current.refund_percentage,
            display_order: dto.display_order ?? current.display_order,
          }
        : this.toInput(current),
    );

    this.assertRuleSet(next);

    Object.assign(rule, {
      hours_before_checkin:
        dto.hours_before_checkin ?? rule.hours_before_checkin,
      refund_percentage: dto.refund_percentage ?? rule.refund_percentage,
      display_order: dto.display_order ?? rule.display_order,
    });

    return this.ruleRepo.save(rule);
  }

  async remove(policyId: string, id: string): Promise<null> {
    const rule = await this.findOne(policyId, id);
    const rules = await this.findRules(policyId);
    const remaining = rules.filter((current) => current.id !== rule.id);

    this.assertRuleSet(remaining.map((current) => this.toInput(current)));

    // Hard deletion keeps the (policy_id, hours_before_checkin) unique index
    // reusable when an administrator replaces the catch-all rule.
    await this.ruleRepo.delete(rule.id);

    return null;
  }
}
