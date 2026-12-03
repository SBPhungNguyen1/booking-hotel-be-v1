import { Column, Entity, JoinColumn, ManyToMany, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { CategoryEntity } from '../../categories/entities/category.entity.js';
import type { Relation } from 'typeorm';
import { HotelEntity } from '../../hotels/entities/hotel.entity.js';

@Entity('amenities')
export class AmenityEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  category_id!: string;

  @ManyToOne(() => CategoryEntity, (category) => category.amenities, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'category_id' })
  category!: Relation<CategoryEntity>;

  @Column({ type: 'varchar' })
  name_en!: string;

  @Column({ type: 'varchar' })
  name_vi!: string;

  @Column({ type: 'varchar' })
  slug!: string;

  @Column({ type: 'varchar' })
  icon!: string;

  @ManyToMany(() => HotelEntity, (hotel) => hotel.amenities)
  hotels!: Relation<HotelEntity[]>;
}
