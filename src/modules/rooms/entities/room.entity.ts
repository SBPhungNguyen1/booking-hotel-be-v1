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
import { HotelEntity } from '../../hotels/entities/hotel.entity.js';
import { RoomImageEntity } from '../../room-images/entities/room-image.entity.js';
import { RoomInventoryEntity } from '../../room-inventories/entities/room-inventory.entity.js';
import { BookingItemEntity } from '../../booking-items/entities/booking-item.entity.js';

@Entity('room_types')
@Index(['hotel_id'])
export class RoomEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  hotel_id!: string;

  @ManyToOne(() => HotelEntity, (hotel) => hotel.rooms, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'hotel_id' })
  hotel!: Relation<HotelEntity>;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'smallint' })
  max_adults!: number;

  @Column({ type: 'smallint', default: 0 })
  max_children!: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bed_type!: string | null;

  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  room_size!: number | null;

  @Column({ type: 'int' })
  total_rooms!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  base_price!: number;

  @Column({ type: 'char', length: 3, default: 'VND' })
  currency!: string;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  // images
  @OneToMany(() => RoomImageEntity, (image) => image.room_type)
  images!: Relation<RoomImageEntity[]>;

  // inventories
  @OneToMany(() => RoomInventoryEntity, (inventory) => inventory.room_type)
  inventories!: Relation<RoomInventoryEntity[]>;

  // booking-items
  @OneToMany(() => BookingItemEntity, (item) => item.room_type)
  booking_items!: Relation<BookingItemEntity[]>;
}
