import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { BookingItemEntity } from '../../booking-items/entities/booking-item.entity.js';

@Entity('booking_item_nights')
@Index(['booking_item_id', 'stay_date'], { unique: true })
export class BookingItemNightEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  booking_item_id!: string;

  @ManyToOne(() => BookingItemEntity, (bookingItem) => bookingItem.nights, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'booking_item_id' })
  booking_item!: Relation<BookingItemEntity>;

  @Column({ type: 'date' })
  stay_date!: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  unit_price!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal!: string;
}
