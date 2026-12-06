import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { CancellationPolicyRuleEntity } from '../cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';
import {
  buildCancellationPolicySnapshot,
  validateCancellationPolicyRules,
} from './cancellation-policy.util.js';
import type { CancellationPolicySnapshot } from './cancellation-policy.types.js';
import { CreateCancellationPolicyDto } from './dto/create-cancellation-policy.dto.js';
import { UpdateCancellationPolicyDto } from './dto/update-cancellation-policy.dto.js';
import { CancellationPolicyEntity } from './entities/cancellation-policy.entity.js';

const UNIQUE_VIOLATION_CODE = '23505';

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  return (
    (error as QueryFailedError & { driverError?: { code?: string } })
      .driverError?.code === UNIQUE_VIOLATION_CODE
  );
}

@Injectable()
export class CancellationPoliciesService {
  constructor(
    @InjectRepository(CancellationPolicyEntity)
    private readonly policyRepo: Repository<CancellationPolicyEntity>,

    @InjectRepository(CancellationPolicyRuleEntity)
    private readonly ruleRepo: Repository<CancellationPolicyRuleEntity>,

    private readonly i18n: I18nService,
  ) {}

  private sortRules(
    policy: CancellationPolicyEntity,
  ): CancellationPolicyEntity {
    policy.rules = [...(policy.rules ?? [])].sort(
      (left, right) =>
        left.display_order - right.display_order ||
        right.hours_before_checkin - left.hours_before_checkin,
    );

    return policy;
  }

  private assertValidRules(dto: CreateCancellationPolicyDto['rules']): void {
    const error = validateCancellationPolicyRules(dto);

    if (error) {
      throw new BadRequestException(
        this.i18n.t(`errors.cancellationPolicy.${error}`),
      );
    }
  }

  private async deactivateOthers(
    manager: EntityManager,
    exceptId?: string,
  ): Promise<void> {
    const query = manager
      .getRepository(CancellationPolicyEntity)
      .createQueryBuilder()
      .update()
      .set({ is_active: false })
      .where('is_active = :active', { active: true });

    if (exceptId) {
      query.andWhere('id <> :exceptId', { exceptId });
    }

    await query.execute();
  }

  private async findWithRules(
    id: string,
    manager?: EntityManager,
  ): Promise<CancellationPolicyEntity> {
    const repo =
      manager?.getRepository(CancellationPolicyEntity) ?? this.policyRepo;
    const policy = await repo.findOne({
      where: { id },
      relations: { rules: true },
    });

    if (!policy) {
      throw new NotFoundException(
        this.i18n.t('errors.cancellationPolicy.notFound'),
      );
    }

    return this.sortRules(policy);
  }

  /**
   * Reads the single active policy inside the caller's transaction. Taking a
   * shared row lock keeps an administrator from replacing the policy while a
   * booking is snapshotting it.
   */
  async findActiveWithRules(
    manager?: EntityManager,
  ): Promise<CancellationPolicyEntity | null> {
    const repo =
      manager?.getRepository(CancellationPolicyEntity) ?? this.policyRepo;

    if (!manager) {
      const policy = await repo.findOne({
        where: { is_active: true },
        relations: { rules: true },
      });

      return policy ? this.sortRules(policy) : null;
    }

    // PostgreSQL rejects FOR SHARE on the nullable side of the LEFT JOIN that
    // TypeORM uses to eager-load rules. Lock the policy row alone, then read
    // its rules in the same transaction. Policy edits lock the same row first,
    // so the rule set cannot change while it is being snapshotted.
    const policy = await repo.findOne({
      where: { is_active: true },
      lock: { mode: 'pessimistic_read' },
    });

    if (!policy) {
      return null;
    }

    policy.rules = await manager
      .getRepository(CancellationPolicyRuleEntity)
      .find({ where: { policy_id: policy.id } });

    return this.sortRules(policy);
  }

  async getActivePolicy(): Promise<CancellationPolicyEntity> {
    const policy = await this.findActiveWithRules();

    if (!policy) {
      throw new NotFoundException(
        this.i18n.t('errors.cancellationPolicy.noActivePolicy'),
      );
    }

    return policy;
  }

  async getActivePolicySnapshot(
    manager?: EntityManager,
  ): Promise<CancellationPolicySnapshot | null> {
    const policy = await this.findActiveWithRules(manager);

    return policy ? buildCancellationPolicySnapshot(policy) : null;
  }

  async create(
    dto: CreateCancellationPolicyDto,
  ): Promise<CancellationPolicyEntity> {
    this.assertValidRules(dto.rules);
    const activate = dto.is_active ?? false;

    try {
      const id = await this.policyRepo.manager.transaction(async (manager) => {
        const policyRepo = manager.getRepository(CancellationPolicyEntity);

        if (activate) {
          await this.deactivateOthers(manager);
        }

        const policy = await policyRepo.save(
          policyRepo.create({
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            is_active: activate,
          }),
        );

        const ruleRepo = manager.getRepository(CancellationPolicyRuleEntity);
        await ruleRepo.save(
          dto.rules.map((rule, index) =>
            ruleRepo.create({
              policy_id: policy.id,
              hours_before_checkin: rule.hours_before_checkin,
              refund_percentage: rule.refund_percentage,
              display_order: rule.display_order ?? index,
            }),
          ),
        );

        return policy.id;
      });

      return this.findWithRules(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.cancellationPolicy.activeConflict'),
        );
      }

      throw error;
    }
  }

  async findAll(): Promise<PaginationResult<CancellationPolicyEntity>> {
    const policies = await this.policyRepo.find({
      relations: { rules: true },
      order: { created_at: 'DESC' },
    });

    return {
      items: policies.map((policy) => this.sortRules(policy)),
      meta: {
        page: 1,
        limit: -1,
        total: policies.length,
        total_pages: 1,
      },
    };
  }

  async findOne(id: string): Promise<CancellationPolicyEntity> {
    return this.findWithRules(id);
  }

  async update(
    id: string,
    dto: UpdateCancellationPolicyDto,
  ): Promise<CancellationPolicyEntity> {
    if (dto.rules !== undefined) {
      this.assertValidRules(dto.rules);
    }

    try {
      await this.policyRepo.manager.transaction(async (manager) => {
        const policyRepo = manager.getRepository(CancellationPolicyEntity);
        const policy = await policyRepo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!policy) {
          throw new NotFoundException(
            this.i18n.t('errors.cancellationPolicy.notFound'),
          );
        }

        if (dto.is_active === true) {
          await this.deactivateOthers(manager, policy.id);
        }

        if (dto.name !== undefined) {
          policy.name = dto.name.trim();
        }

        if (dto.description !== undefined) {
          policy.description = dto.description?.trim() || null;
        }

        if (dto.is_active !== undefined) {
          policy.is_active = dto.is_active;
        }

        await policyRepo.save(policy);

        if (dto.rules !== undefined) {
          const ruleRepo = manager.getRepository(CancellationPolicyRuleEntity);

          // Rules are replaced as a set so a stale threshold can never leak
          // into a later snapshot. Hard deletion keeps the unique constraint
          // on (policy_id, hours_before_checkin) usable.
          await ruleRepo.delete({ policy_id: policy.id });
          await ruleRepo.save(
            dto.rules.map((rule, index) =>
              ruleRepo.create({
                policy_id: policy.id,
                hours_before_checkin: rule.hours_before_checkin,
                refund_percentage: rule.refund_percentage,
                display_order: rule.display_order ?? index,
              }),
            ),
          );
        }
      });

      return this.findWithRules(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.cancellationPolicy.activeConflict'),
        );
      }

      throw error;
    }
  }

  async activate(id: string): Promise<CancellationPolicyEntity> {
    await this.policyRepo.manager.transaction(async (manager) => {
      const policyRepo = manager.getRepository(CancellationPolicyEntity);
      const policy = await policyRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!policy) {
        throw new NotFoundException(
          this.i18n.t('errors.cancellationPolicy.notFound'),
        );
      }

      await this.deactivateOthers(manager, policy.id);
      policy.is_active = true;
      await policyRepo.save(policy);
    });

    return this.findWithRules(id);
  }

  async remove(id: string): Promise<null> {
    await this.policyRepo.manager.transaction(async (manager) => {
      const policyRepo = manager.getRepository(CancellationPolicyEntity);
      const policy = await policyRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!policy) {
        throw new NotFoundException(
          this.i18n.t('errors.cancellationPolicy.notFound'),
        );
      }

      if (policy.is_active) {
        throw new BadRequestException(
          this.i18n.t('errors.cancellationPolicy.cannotDeleteActive'),
        );
      }

      await manager
        .getRepository(CancellationPolicyRuleEntity)
        .softDelete({ policy_id: policy.id });
      await policyRepo.softDelete(policy.id);
    });

    return null;
  }
}
