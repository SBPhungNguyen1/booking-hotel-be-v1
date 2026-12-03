import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { HotelImageEntity } from './entities/hotel-image.entity.js';
import { HotelImagesController } from './hotel-images.controller.js';
import { HotelImagesService } from './hotel-images.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([HotelImageEntity, HotelEntity, PartnerEntity]),
  ],
  controllers: [HotelImagesController],
  providers: [HotelImagesService],
})
export class HotelImagesModule {}
