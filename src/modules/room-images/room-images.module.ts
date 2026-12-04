import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { RoomImageEntity } from './entities/room-image.entity.js';
import { RoomImagesController } from './room-images.controller.js';
import { RoomImagesService } from './room-images.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoomImageEntity,
      RoomEntity,
      HotelEntity,
      PartnerEntity,
    ]),
  ],
  controllers: [RoomImagesController],
  providers: [RoomImagesService],
})
export class RoomImagesModule {}
