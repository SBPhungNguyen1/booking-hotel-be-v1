import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { RoomEntity } from '../../rooms/entities/room.entity.js';

@Entity('room_images')
@Index(['room_type_id', 'display_order'])
export class RoomImageEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  room_type_id!: string;

  @ManyToOne(() => RoomEntity, (room) => room.images, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'room_type_id' })
  room_type!: Relation<RoomEntity>;

  @Column({ type: 'text' })
  image_url!: string;

  @Column({ type: 'int', default: 0 })
  display_order!: number;
}
