import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { HotelEntity } from '../../hotels/entities/hotel.entity.js';

@Entity('hotel_images')
@Index(['hotel_id', 'display_order'])
// A hotel can only have one thumbnail at a time. This partial unique index is
// the database-level guarantee behind the transactional thumbnail updates.
@Index('uq_hotel_images_thumbnail', ['hotel_id'], {
  unique: true,
  where: '"is_thumbnail" = true',
})
export class HotelImageEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  hotel_id!: string;

  @ManyToOne(() => HotelEntity, (hotel) => hotel.images, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'hotel_id' })
  hotel!: Relation<HotelEntity>;

  @Column({ type: 'text' })
  image_url!: string;

  @Column({ type: 'boolean', default: false })
  is_thumbnail!: boolean;

  @Column({ type: 'int', default: 0 })
  display_order!: number;
}
