import { Column, Entity, Index, OneToMany } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { BookingEntity } from '../../bookings/entities/booking.entity.js';
import { CancellationPolicyRuleEntity } from '../../cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';

@Entity('cancellation_policies')
@Index('UQ_cancellation_policies_one_active', ['is_active'], {
  unique: true,
  where: '"is_active" = true',
})
export class CancellationPolicyEntity extends BaseEntity {
  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: false })
  is_active: boolean;

  @OneToMany(() => CancellationPolicyRuleEntity, (rule) => rule.policy)
  rules: Relation<CancellationPolicyRuleEntity[]>;

  @OneToMany(() => BookingEntity, (booking) => booking.cancellation_policy)
  bookings: Relation<BookingEntity[]>;
}
