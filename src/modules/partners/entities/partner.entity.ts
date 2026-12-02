import { Column, Entity, JoinColumn, OneToOne } from 'typeorm';
import type { Relation } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';

@Entity('partner_profiles')
export class PartnerEntity extends BaseEntity {
  @Column({
    name: 'user_id',
    type: 'uuid',
    unique: true,
  })
  user_id!: string;

  @OneToOne(() => UserEntity, (user) => user.partner_profile, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'user_id',
    referencedColumnName: 'id',
  })
  user!: Relation<UserEntity>;

  @Column({
    name: 'business_name',
    type: 'varchar',
    length: 255,
  })
  business_name!: string;

  @Column({
    name: 'business_phone',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  business_phone!: string | null;

  @Column({
    name: 'business_email',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  business_email!: string | null;

  @Column({
    name: 'tax_code',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  tax_code!: string | null;
}
