import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { PaymentEntity } from '../../payments/entities/payment.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';

@Entity('refunds')
@Index('UQ_refunds_idempotency_key', ['idempotency_key'], {
  unique: true,
})
@Index('IDX_refunds_payment_id', ['payment_id'])
@Index('IDX_refunds_payment_status', ['payment_id', 'status'])
@Index('IDX_refunds_status', ['status'])
@Index('IDX_refunds_provider_refund_id', ['provider_refund_id'])
@Check('CHK_refunds_amount_positive', '"amount" > 0')
export class RefundEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  payment_id: string;

  @ManyToOne(() => PaymentEntity, (payment) => payment.refunds, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'payment_id' })
  payment: Relation<PaymentEntity>;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
  })
  amount: string;

  @Column({ type: 'char', length: 3 })
  currency: string;

  @Column({ type: 'varchar', length: 30 })
  status: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  provider_refund_id: string | null;

  // Unique through the named index above, so the idempotency key is also
  // usable by the provider as a retry-safe idempotency value.
  @Column({ type: 'varchar', length: 255 })
  idempotency_key: string;

  @Column({ type: 'text', nullable: true })
  failure_reason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  requested_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  processed_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  failed_at: Date | null;

  // CASH refunds are paid out manually. The administrator who recorded the
  // payout is kept for audit; online refunds leave this null.
  @Column({ type: 'uuid', nullable: true })
  processed_by_id: string | null;

  @ManyToOne(() => UserEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'processed_by_id' })
  processed_by: Relation<UserEntity> | null;
}
