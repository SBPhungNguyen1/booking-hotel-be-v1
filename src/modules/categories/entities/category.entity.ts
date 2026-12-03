import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { AmenityEntity } from '../../amenities/entities/amenity.entity.js';
import type { Relation } from 'typeorm';

@Entity('amenity_categories')
@Index('IDX_amenity_categories_slug_active', ['slug'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
export class CategoryEntity extends BaseEntity {
  @Column({ type: 'varchar' })
  name_en!: string;

  @Column({ type: 'varchar' })
  name_vi!: string;

  @Column({ type: 'varchar' }) // unique - but can be reused once deleted (only 1 at a time)
  slug!: string;

  @Column({ type: 'varchar' })
  icon!: string;

  @Column({ type: 'int' })
  display_order!: number;

  @OneToMany(() => AmenityEntity, (amenity) => amenity.category)
  amenities!: Relation<AmenityEntity[]>;
}
