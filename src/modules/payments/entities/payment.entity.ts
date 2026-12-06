import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { BookingEntity } from '../../bookings/entities/booking.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { RefundEntity } from '../../refunds/entities/refund.entity.js';

@Entity('payments')
@Index(['booking_id'])
@Index(['transaction_reference'])
@Index(['provider_reference'])
@Index(['booking_id', 'status'])
export class PaymentEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  booking_id!: string;

  @ManyToOne(() => BookingEntity, (booking) => booking.payments, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'booking_id' })
  booking!: Relation<BookingEntity>;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount!: string;

  @Column({ type: 'char', length: 3, default: 'VND' })
  currency!: string;

  @Column({ type: 'varchar', length: 50 })
  payment_method!: string;

  @Column({ type: 'varchar', length: 30 })
  status!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  transaction_reference!: string | null;

  // Adapter that created this attempt, e.g. CASH, STRIPE or MOMO. Kept
  // separate from payment_method so a later gateway migration stays auditable.
  @Column({ type: 'varchar', length: 50, nullable: true })
  provider!: string | null;

  // Provider-side session/order identifier used to match callbacks.
  @Column({ type: 'varchar', length: 255, nullable: true })
  provider_reference!: string | null;

  // Hosted checkout URL or deeplink for online providers. Never set for CASH.
  @Column({ type: 'text', nullable: true })
  payment_url!: string | null;

  @Column({ type: 'text', nullable: true })
  failure_reason!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paid_at!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  failed_at!: Date | null;

  // cash only
  @Column({ type: 'uuid', nullable: true })
  collected_by_id!: string | null;

  @ManyToOne(() => UserEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'collected_by_id' })
  collected_by!: Relation<UserEntity> | null;

  @Column({ type: 'timestamptz', nullable: true })
  collected_at!: Date | null;

  // refund
  @OneToMany(() => RefundEntity, (refund) => refund.payment)
  refunds: Relation<RefundEntity[]>;
}
