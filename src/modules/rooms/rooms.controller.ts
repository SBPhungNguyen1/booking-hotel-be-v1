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
  Query,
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
import { CreateRoomDto } from './dto/create-room.dto.js';
import { QueryRoomDto } from './dto/query-room.dto.js';
import { UpdateRoomDto } from './dto/update-room.dto.js';
import { RoomEntity } from './entities/room.entity.js';
import { RoomsService } from './rooms.service.js';

@ApiTags('Hotel Rooms')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('hotels/:hotelId/rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a room type (owning PARTNER only)' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiBody({ type: CreateRoomDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Room type created',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows room management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  create(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Body() createRoomDto: CreateRoomDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.create(hotelId, createRoomDto, request.user);
  }

  @Get()
  @ApiOperation({ summary: 'List room types of an owned hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated room types, returned in data.items with data.meta',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Query() query: QueryRoomDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.findAllForHotel(hotelId, query, request.user);
  }

  @Get(':roomId')
  @ApiOperation({ summary: 'Get one room type of an owned hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room type',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  findOne(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.findOneForHotel(hotelId, roomId, request.user);
  }

  @Patch(':roomId')
  @ApiOperation({ summary: 'Update a room type of an editable hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiBody({ type: UpdateRoomDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room type updated',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows room management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  update(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() updateRoomDto: UpdateRoomDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.update(
      hotelId,
      roomId,
      updateRoomDto,
      request.user,
    );
  }

  @Delete(':roomId')
  @ApiOperation({ summary: 'Soft delete a room type of an editable hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room type deleted',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows room management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  remove(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.remove(hotelId, roomId, request.user);
  }

  @Patch(':roomId/activate')
  @ApiOperation({ summary: 'Activate a room type of an editable hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room type activated',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows room management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  activate(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.activate(hotelId, roomId, request.user);
  }

  @Patch(':roomId/deactivate')
  @ApiOperation({ summary: 'Deactivate a room type of an editable hotel' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room type deactivated',
    type: RoomEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows room management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  deactivate(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomsService.deactivate(hotelId, roomId, request.user);
  }
}
