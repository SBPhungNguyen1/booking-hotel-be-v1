import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { Relation } from 'typeorm';

import { BaseEntity } from '../../../common/entities/base.entity.js';
import { RoomEntity } from '../../rooms/entities/room.entity.js';

@Entity('room_inventories')
@Index(['room_type_id', 'date'], { unique: true })
@Check('chk_room_inventory_total_rooms', '"total_rooms" >= 0')
@Check('chk_room_inventory_reserved_rooms', '"reserved_rooms" >= 0')
@Check(
  'chk_room_inventory_reserved_not_exceed_total',
  '"reserved_rooms" <= "total_rooms"',
)
@Check('chk_room_inventory_price_per_night', '"price_per_night" >= 0')
export class RoomInventoryEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  room_type_id!: string;

  @ManyToOne(() => RoomEntity, (room) => room.inventories, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'room_type_id' })
  room_type!: Relation<RoomEntity>;

  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'int' })
  total_rooms!: number;

  @Column({ type: 'int', default: 0 })
  reserved_rooms!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  price_per_night!: string;

  @Column({ type: 'boolean', default: false })
  is_closed!: boolean;
}
