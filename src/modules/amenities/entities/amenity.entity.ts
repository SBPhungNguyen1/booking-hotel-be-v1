import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { CategoryEntity } from '../../categories/entities/category.entity.js';
import type { Relation } from 'typeorm';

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
}
