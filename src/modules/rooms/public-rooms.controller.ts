import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { QueryPublicRoomDto } from './dto/query-public-room.dto.js';
import { RoomEntity } from './entities/room.entity.js';
import { RoomsService } from './rooms.service.js';

// The Partner controller owns GET /hotels/:hotelId/rooms, so public discovery
// lives under its own prefix instead of duplicating that route.
@ApiTags('Public Hotel Rooms')
@Public()
@Controller('public/hotels/:hotelId/rooms')
export class PublicRoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  @ApiOperation({ summary: 'List active room types of an approved hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated active room types, returned in data.items with data.meta',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Query() query: QueryPublicRoomDto,
  ) {
    return this.roomsService.findPublicAll(hotelId, query);
  }

  @Get(':roomId')
  @ApiOperation({ summary: 'Get an active room type of an approved hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Active room type',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found or not publicly available',
  })
  findOne(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ) {
    return this.roomsService.findPublicOne(hotelId, roomId);
  }
}
