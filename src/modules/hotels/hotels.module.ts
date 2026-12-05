import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { HotelImageEntity } from '../hotel-images/entities/hotel-image.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { AdminHotelsController } from './admin-hotels.controller.js';
import { HotelEntity } from './entities/hotel.entity.js';
import { HotelsController } from './hotels.controller.js';
import { HotelsService } from './hotels.service.js';
import { PublicHotelsController } from './public-hotels.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      HotelEntity,
      PartnerEntity,
      AmenityEntity,
      HotelImageEntity,
    ]),
    ReviewsModule,
  ],
  controllers: [
    HotelsController,
    AdminHotelsController,
    PublicHotelsController,
  ],
  providers: [HotelsService],
})
export class HotelsModule {}
