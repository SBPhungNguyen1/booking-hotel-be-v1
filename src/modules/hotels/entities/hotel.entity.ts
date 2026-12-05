import {
  Column,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { PartnerEntity } from '../../partners/entities/partner.entity.js';
import { UserEntity } from '../../users/entities/user.entity.js';
import { HotelStatus } from '../../../common/enums/hotel-status.enum.js';
import { AmenityEntity } from '../../amenities/entities/amenity.entity.js';
import { HotelImageEntity } from '../../hotel-images/entities/hotel-image.entity.js';
import { RoomEntity } from '../../rooms/entities/room.entity.js';
import { ReviewEntity } from '../../reviews/entities/review.entity.js';

@Entity('hotels')
export class HotelEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  partner_id!: string;

  @ManyToOne(() => PartnerEntity, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'partner_id' })
  partner!: Relation<PartnerEntity>;

  @Column({ type: 'uuid', nullable: true })
  approved_by_id!: string | null;

  @ManyToOne(() => UserEntity, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'approved_by_id' })
  approved_by!: Relation<UserEntity> | null;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 300 }) // unique - but can be reused once deleted (only 1 at a time)
  slug!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 50 })
  hotel_type!: string;

  @Column({ type: 'smallint', nullable: true })
  star_rating!: number | null;

  @Column({ type: 'varchar', length: 500 })
  address!: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  ward!: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  district!: string | null;

  @Column({ type: 'varchar', length: 150 })
  city!: string;

  @Column({ type: 'varchar', length: 100 })
  country!: string;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  latitude!: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  longitude!: string | null;

  @Column({ type: 'time', nullable: true })
  check_in_time!: string | null;

  @Column({ type: 'time', nullable: true })
  check_out_time!: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    default: HotelStatus.DRAFT,
  })
  status!: HotelStatus;

  @Column({ type: 'text', nullable: true })
  rejection_reason!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  approved_at!: Date | null;

  @ManyToMany(() => AmenityEntity, (amenity) => amenity.hotels)
  @JoinTable({
    name: 'hotel_amenities',
    joinColumn: {
      name: 'hotel_id',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'amenity_id',
      referencedColumnName: 'id',
    },
  })
  amenities!: Relation<AmenityEntity[]>;

  // images
  @OneToMany(() => HotelImageEntity, (hotelImage) => hotelImage.hotel)
  images!: Relation<HotelImageEntity[]>;

  // rooms
  @OneToMany(() => RoomEntity, (room) => room.hotel)
  rooms!: Relation<RoomEntity[]>;

  // reviews
  @OneToMany(() => ReviewEntity, (review) => review.hotel)
  reviews!: Relation<ReviewEntity[]>;
}
