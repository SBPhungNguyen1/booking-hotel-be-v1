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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BulkCreateRoomInventoryDto } from './dto/bulk-create-room-inventory.dto.js';
import { BulkCreateRoomInventoryResponseDto } from './dto/bulk-create-room-inventory-response.dto.js';
import { CreateRoomInventoryDto } from './dto/create-room-inventory.dto.js';
import { QueryRoomInventoriesDto } from './dto/query-room-inventories.dto.js';
import { RoomInventoryResponseDto } from './dto/room-inventory-response.dto.js';
import { UpdateRoomInventoryDto } from './dto/update-room-inventory.dto.js';
import { RoomInventoriesService } from './room-inventories.service.js';
import { MAX_ROOM_INVENTORY_RANGE_DAYS } from './room-inventory.constants.js';

@ApiTags('Room Inventories')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('hotels/:hotelId/rooms/:roomId/inventories')
export class RoomInventoriesController {
  constructor(
    private readonly roomInventoriesService: RoomInventoriesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Create daily inventory for an owned room type',
    description:
      'Creates one inventory record for the date in the route hierarchy. Partners cannot set reserved_rooms above 0.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiBody({ type: CreateRoomInventoryDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Room inventory created',
    type: RoomInventoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid date, quantity, price or the hotel is not in a status that allows inventory management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Inventory already exists for this room type and date',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  create(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() createRoomInventoryDto: CreateRoomInventoryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.create(
      hotelId,
      roomId,
      createRoomInventoryDto,
      request.user,
    );
  }

  @Post('bulk')
  @ApiOperation({
    summary: 'Create daily inventory for an inclusive date range',
    description:
      `Creates one record per calendar date from start_date to end_date, inclusive. ` +
      `The range may not exceed ${MAX_ROOM_INVENTORY_RANGE_DAYS} days. The operation is atomic: ` +
      'if any date already has active inventory, no record is written.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiBody({ type: BulkCreateRoomInventoryDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Inventory created for every date in the range',
    type: BulkCreateRoomInventoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid date, inverted/oversized range, invalid quantity/price or a hotel that is not editable',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'One or more dates already have inventory',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  bulkCreate(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() bulkCreateRoomInventoryDto: BulkCreateRoomInventoryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.bulkCreate(
      hotelId,
      roomId,
      bulkCreateRoomInventoryDto,
      request.user,
    );
  }

  @Get()
  @ApiOperation({
    summary: 'List inventory of an owned room type',
    description:
      'Returns records ordered by date ascending. available_rooms is total_rooms - reserved_rooms; ' +
      'bookable_rooms is 0 when is_closed is true.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiQuery({
    name: 'start_date',
    required: false,
    example: '2026-12-10',
    description: 'Inclusive lower bound (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'end_date',
    required: false,
    example: '2026-12-20',
    description: 'Inclusive upper bound (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Inventory records ordered by date ascending',
    type: [RoomInventoryResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date or range',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or room type not found for the authenticated partner',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Query() query: QueryRoomInventoriesDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.findAll(
      hotelId,
      roomId,
      query,
      request.user,
    );
  }

  // Declared before :inventoryId so the literal "date" segment is not parsed
  // as an inventory id.
  @Get('date/:date')
  @ApiOperation({ summary: 'Get inventory for one date of an owned room type' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({
    name: 'date',
    description: 'Calendar date in YYYY-MM-DD format',
    example: '2026-12-10',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Inventory for the date',
    type: RoomInventoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel, room type or inventory not found',
  })
  findOneByDate(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('date') date: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.findOneByDate(
      hotelId,
      roomId,
      date,
      request.user,
    );
  }

  @Get(':inventoryId')
  @ApiOperation({ summary: 'Get one inventory record of an owned room type' })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({
    name: 'inventoryId',
    description: 'Room inventory UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room inventory',
    type: RoomInventoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel, room type or inventory not found',
  })
  findOne(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('inventoryId', ParseUUIDPipe) inventoryId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.findOne(
      hotelId,
      roomId,
      inventoryId,
      request.user,
    );
  }

  @Patch(':inventoryId')
  @ApiOperation({
    summary: 'Update quantity, price or closure of an inventory date',
    description:
      'Only total_rooms, price_per_night and is_closed can change. date, room_type_id and ' +
      'reserved_rooms are immutable through this Partner endpoint.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({
    name: 'inventoryId',
    description: 'Room inventory UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateRoomInventoryDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room inventory updated',
    type: RoomInventoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'total_rooms below reserved_rooms, above room type capacity, invalid price or a hotel that is not editable',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel, room type or inventory not found',
  })
  update(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('inventoryId', ParseUUIDPipe) inventoryId: string,
    @Body() updateRoomInventoryDto: UpdateRoomInventoryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.update(
      hotelId,
      roomId,
      inventoryId,
      updateRoomInventoryDto,
      request.user,
    );
  }

  @Delete(':inventoryId')
  @ApiOperation({
    summary: 'Soft delete an inventory record without reservations',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiParam({
    name: 'inventoryId',
    description: 'Room inventory UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Room inventory deleted',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in a status that allows inventory management (DRAFT, REJECTED or APPROVED)',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Inventory still has reserved rooms',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel, room type or inventory not found',
  })
  remove(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Param('inventoryId', ParseUUIDPipe) inventoryId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.roomInventoriesService.remove(
      hotelId,
      roomId,
      inventoryId,
      request.user,
    );
  }
}
