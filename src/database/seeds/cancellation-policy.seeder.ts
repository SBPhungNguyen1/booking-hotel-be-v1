import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { CancellationPolicyRuleEntity } from '../../modules/cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';
import { CancellationPolicyEntity } from '../../modules/cancellation-policies/entities/cancellation-policy.entity.js';
import { buildCancellationPolicySnapshot } from '../../modules/cancellation-policies/cancellation-policy.util.js';
import { SeedContext } from './seed.context.js';
import { logger, seedId } from './seed.utils.js';

const DEFAULT_RULES = [
  { hours_before_checkin: 48, refund_percentage: 100, display_order: 0 },
  { hours_before_checkin: 24, refund_percentage: 50, display_order: 1 },
  { hours_before_checkin: 0, refund_percentage: 0, display_order: 2 },
];

/**
 * Bookings snapshot the single active cancellation policy. If the development
 * database already has one it is reused as-is; otherwise the default policy is
 * created so bookings and refunds stay meaningful.
 */
export default class CancellationPolicySeeder implements Seeder {
  private readonly log = logger('CancellationPolicy');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const policyRepo = dataSource.getRepository(CancellationPolicyEntity);
    let policy = await policyRepo.findOne({
      where: { is_active: true },
      relations: { rules: true },
    });

    if (!policy) {
      policy = await dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(CancellationPolicyEntity);
        const saved = await repo.save(
          repo.create({
            id: seedId('cancellation-policy:default'),
            name: 'Standard Cancellation Policy',
            description:
              'Free cancellation up to 48 hours before check-in. 50% refund up to 24 hours. ' +
              'No refund after that.',
            is_active: true,
          }),
        );

        const ruleRepo = manager.getRepository(CancellationPolicyRuleEntity);
        await ruleRepo.save(
          DEFAULT_RULES.map((rule) =>
            ruleRepo.create({
              id: seedId(`cancellation-policy-rule:${rule.hours_before_checkin}`),
              policy_id: saved.id,
              hours_before_checkin: rule.hours_before_checkin,
              refund_percentage: rule.refund_percentage,
              display_order: rule.display_order,
            }),
          ),
        );

        return repo.findOne({
          where: { id: saved.id },
          relations: { rules: true },
        });
      });
    }

    if (!policy) {
      throw new Error('[Seeder] Could not create the cancellation policy');
    }

    this.context.cancellationPolicyId = policy.id;
    this.context.cancellationPolicySnapshot =
      buildCancellationPolicySnapshot(policy);

    this.log.info(`active policy: ${policy.name} (${policy.id})`);
  }
}
