import { Module } from '@nestjs/common';
import { RoomImagesService } from './room-images.service.js';
import { RoomImagesController } from './room-images.controller.js';

@Module({
  controllers: [RoomImagesController],
  providers: [RoomImagesService],
})
export class RoomImagesModule {}
