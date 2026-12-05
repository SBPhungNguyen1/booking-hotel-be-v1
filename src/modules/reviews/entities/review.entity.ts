import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { BookingEntity } from '../../bookings/entities/booking.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { HotelEntity } from '../../hotels/entities/hotel.entity.js';

@Entity('reviews')
@Index(['booking_id'], { unique: true })
@Index(['customer_id'])
@Index(['hotel_id'])
@Check('chk_review_rating', '"rating" BETWEEN 1 AND 5')
export class ReviewEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  booking_id!: string;

  @OneToOne(() => BookingEntity, (booking) => booking.review)
  @JoinColumn({ name: 'booking_id' })
  booking!: Relation<BookingEntity>;

  @Column({ type: 'uuid' })
  customer_id!: string;

  @ManyToOne(() => UserEntity, (user) => user.reviews)
  @JoinColumn({ name: 'customer_id' })
  customer!: Relation<UserEntity>;

  @Column({ type: 'uuid' })
  hotel_id!: string;

  @ManyToOne(() => HotelEntity, (hotel) => hotel.reviews)
  @JoinColumn({ name: 'hotel_id' })
  hotel!: Relation<HotelEntity>;

  @Column({ type: 'smallint' })
  rating!: number;

  @Column({ type: 'text', nullable: true })
  comment!: string | null;

  @Column({ type: 'text', nullable: true })
  partner_reply!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  replied_at!: Date | null;
}
