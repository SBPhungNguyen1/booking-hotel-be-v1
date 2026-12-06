import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { CancellationPolicyEntity } from '../../cancellation-policies/entities/cancellation-policy.entity.js';

@Entity('cancellation_policy_rules')
@Index(
  'UQ_cancellation_policy_rules_policy_hours',
  ['policy_id', 'hours_before_checkin'],
  {
    unique: true,
  },
)
@Index('IDX_cancellation_policy_rules_policy_order', [
  'policy_id',
  'display_order',
])
@Check('CHK_cancellation_policy_rules_hours', '"hours_before_checkin" >= 0')
@Check(
  'CHK_cancellation_policy_rules_percentage',
  '"refund_percentage" >= 0 AND "refund_percentage" <= 100',
)
export class CancellationPolicyRuleEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  policy_id: string;

  @ManyToOne(() => CancellationPolicyEntity, (policy) => policy.rules, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'policy_id' })
  policy: Relation<CancellationPolicyEntity>;

  @Column({ type: 'int' })
  hours_before_checkin: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
  })
  refund_percentage: number;

  @Column({ type: 'int', default: 0 })
  display_order: number;
}
