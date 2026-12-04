import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { AvailabilityController } from './availability.controller.js';
import { RoomInventoryEntity } from './entities/room-inventory.entity.js';
import { PublicRoomAvailabilityController } from './public-room-availability.controller.js';
import { RoomInventoriesController } from './room-inventories.controller.js';
import { RoomInventoriesService } from './room-inventories.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoomInventoryEntity,
      RoomEntity,
      HotelEntity,
      PartnerEntity,
    ]),
  ],
  controllers: [
    RoomInventoriesController,
    PublicRoomAvailabilityController,
    AvailabilityController,
  ],
  providers: [RoomInventoriesService],
  exports: [RoomInventoriesService],
})
export class RoomInventoriesModule {}
