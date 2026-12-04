import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomImageEntity } from '../room-images/entities/room-image.entity.js';
import { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';
import { RoomEntity } from './entities/room.entity.js';
import { PublicRoomsController } from './public-rooms.controller.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoomEntity,
      RoomImageEntity,
      RoomInventoryEntity,
      HotelEntity,
      PartnerEntity,
    ]),
  ],
  controllers: [RoomsController, PublicRoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
