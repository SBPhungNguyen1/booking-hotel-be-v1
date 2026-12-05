import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { BookingStatus } from '../../../common/enums/booking.enum.js';
import { BookingItemEntity } from '../../booking-items/entities/booking-item.entity.js';
import { PaymentEntity } from '../../payments/entities/payment.entity.js';
import { ReviewEntity } from '../../reviews/entities/review.entity.js';

@Entity('bookings')
@Index(['booking_code'], { unique: true })
@Index(['customer_id'])
@Index(['customer_id', 'created_at'])
@Index(['status', 'expires_at'])
export class BookingEntity extends BaseEntity {
  @Column({ type: 'varchar', length: 50 })
  booking_code!: string;

  @Column({ type: 'uuid' })
  customer_id!: string;

  @ManyToOne(() => UserEntity, (user) => user.bookings, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'customer_id' })
  customer!: Relation<UserEntity>;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    default: BookingStatus.PENDING,
  })
  status!: BookingStatus;

  @Column({ type: 'date' })
  check_in_date!: string;

  @Column({ type: 'date' })
  check_out_date!: string;

  @Column({ type: 'smallint' })
  adults!: number;

  @Column({ type: 'smallint', default: 0 })
  children!: number;

  @Column({ type: 'varchar', length: 150 })
  guest_name!: string;

  @Column({ type: 'varchar', length: 255 })
  guest_email!: string;

  @Column({ type: 'varchar', length: 20 })
  guest_phone!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  discount_amount!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  total_amount!: string;

  @Column({ type: 'char', length: 3, default: 'VND' })
  currency!: string;

  @Column({ type: 'text', nullable: true })
  special_requests!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  expires_at!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  confirmed_at!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelled_at!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completed_at!: Date | null;

  // booking-items
  @OneToMany(() => BookingItemEntity, (item) => item.booking)
  items!: Relation<BookingItemEntity[]>;

  // payments
  @OneToMany(() => PaymentEntity, (payment) => payment.booking)
  payments!: Relation<PaymentEntity[]>;

  // review
  @OneToOne(() => ReviewEntity, (review) => review.booking)
  review!: Relation<ReviewEntity> | null;
}
