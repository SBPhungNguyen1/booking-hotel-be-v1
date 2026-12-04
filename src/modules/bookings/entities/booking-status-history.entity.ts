import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { BookingStatus } from '../../../common/enums/booking.enum.js';
import { BookingEntity } from './booking.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';

// Documented in about.md section 4.5. This table has no updated_at or
// deleted_at columns, so it does not extend BaseEntity.
@Entity('booking_status_history')
@Index(['booking_id', 'created_at'])
export class BookingStatusHistoryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  booking_id!: string;

  @ManyToOne(() => BookingEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'booking_id' })
  booking!: Relation<BookingEntity>;

  @Column({ type: 'uuid', nullable: true })
  changed_by!: string | null;

  @ManyToOne(() => UserEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by' })
  changed_by_user!: Relation<UserEntity> | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  old_status!: BookingStatus | null;

  @Column({ type: 'varchar', length: 30 })
  new_status!: BookingStatus;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  created_at!: Date;
}
