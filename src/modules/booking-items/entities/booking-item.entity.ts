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
import { RoomEntity } from '../../rooms/entities/room.entity.js';
import { BookingItemNightEntity } from '../../booking-item-nights/entities/booking-item-night.entity.js';

@Entity('booking_items')
@Index(['booking_id'])
@Index(['room_type_id'])
export class BookingItemEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  booking_id!: string;

  @ManyToOne(() => BookingEntity, (booking) => booking.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'booking_id' })
  booking!: Relation<BookingEntity>;

  @Column({ type: 'uuid' })
  room_type_id!: string;

  @ManyToOne(() => RoomEntity, (room) => room.booking_items, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'room_type_id' })
  room_type!: Relation<RoomEntity>;

  @Column({ type: 'varchar', length: 150 })
  room_name_snapshot!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'smallint' })
  adults!: number;

  @Column({ type: 'smallint', default: 0 })
  children!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  unit_price_snapshot!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal!: string;

  // booking-item-nights
  @OneToMany(() => BookingItemNightEntity, (night) => night.booking_item)
  nights!: Relation<BookingItemNightEntity[]>;
}
