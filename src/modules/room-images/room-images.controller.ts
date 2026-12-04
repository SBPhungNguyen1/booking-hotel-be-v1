import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { RoomImagesService } from './room-images.service.js';
import { CreateRoomImageDto } from './dto/create-room-image.dto.js';
import { UpdateRoomImageDto } from './dto/update-room-image.dto.js';

@Controller('room-images')
export class RoomImagesController {
  constructor(private readonly roomImagesService: RoomImagesService) {}

  @Post()
  create(@Body() createRoomImageDto: CreateRoomImageDto) {
    return this.roomImagesService.create(createRoomImageDto);
  }

  @Get()
  findAll() {
    return this.roomImagesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roomImagesService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateRoomImageDto: UpdateRoomImageDto) {
    return this.roomImagesService.update(+id, updateRoomImageDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.roomImagesService.remove(+id);
  }
}
