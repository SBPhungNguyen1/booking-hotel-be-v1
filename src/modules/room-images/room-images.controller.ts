import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreateRoomImageDto } from './dto/create-room-image.dto.js';
import { ReorderRoomImagesDto } from './dto/reorder-room-images.dto.js';
import { RoomImageResponseDto } from './dto/room-image-response.dto.js';
import { UpdateRoomImageDto } from './dto/update-room-image.dto.js';
import { RoomImagesService } from './room-images.service.js';

@ApiTags('Room Images')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('hotels/:hotelId/rooms/:roomId/images')
export class RoomImagesController {
  constructor(private readonly roomImagesService: RoomImagesService) {}

  @Post()
  @ApiOperation({ summary: 'Add an image to an owned room type' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiBody({ type: CreateRoomImageDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Room image added',
    type: RoomImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid image URL or the hotel is not in a status that allows image management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  create(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() createRoomImageDto: CreateRoomImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.create(
      hotelId,
      roomId,
      createRoomImageDto,
      request.user,
    );
  }

  @Get()
  @ApiOperation({
    summary: 'List images of an owned room type ordered by display_order',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Images ordered by display_order ascending',
    type: [RoomImageResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.findAll(hotelId, roomId, request.user);
  }

  // Declared before :imageId so the literal "reorder" segment is not parsed as
  // an image id.
  @Patch('reorder')
  @ApiOperation({ summary: 'Reorder images of an owned room type atomically' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiBody({ type: ReorderRoomImagesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Images reordered and returned in display order',
    type: [RoomImageResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Duplicate ids or a hotel that is not editable',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel, room type or an image of the room type not found',
  })
  reorder(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() reorderRoomImagesDto: ReorderRoomImagesDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.reorder(
      hotelId,
      roomId,
      reorderRoomImagesDto,
      request.user,
    );
  }

  @Get(':imageId')
  @ApiOperation({ summary: 'Get an image of an owned room type' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Room image UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room image',
    type: RoomImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Hotel, room type or image not found for the authenticated partner',
  })
  findOne(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.findOne(
      hotelId,
      roomId,
      imageId,
      request.user,
    );
  }

  @Patch(':imageId')
  @ApiOperation({ summary: 'Update an image URL or display order' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Room image UUID', format: 'uuid' })
  @ApiBody({ type: UpdateRoomImageDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room image updated',
    type: RoomImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid image URL or the hotel is not in a status that allows image management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Hotel, room type or image not found for the authenticated partner',
  })
  update(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body() updateRoomImageDto: UpdateRoomImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.update(
      hotelId,
      roomId,
      imageId,
      updateRoomImageDto,
      request.user,
    );
  }

  @Delete(':imageId')
  @ApiOperation({ summary: 'Soft delete an image of an owned room type' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Room image UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room image deleted',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows image management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Hotel, room type or image not found for the authenticated partner',
  })
  remove(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomImagesService.remove(
      hotelId,
      roomId,
      imageId,
      request.user,
    );
  }
}
