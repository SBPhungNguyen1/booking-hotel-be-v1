import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CategoryEntity } from '../categories/entities/category.entity.js';
import { AmenitiesController } from './amenities.controller.js';
import { AmenitiesService } from './amenities.service.js';
import { AmenityEntity } from './entities/amenity.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([AmenityEntity, CategoryEntity])],
  controllers: [AmenitiesController],
  providers: [AmenitiesService],
})
export class AmenitiesModule {}
