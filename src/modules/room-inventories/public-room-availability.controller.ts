import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { PublicRoomAvailabilityResponseDto } from './dto/public-room-availability-response.dto.js';
import { QueryPublicAvailabilityDto } from './dto/query-public-availability.dto.js';
import { RoomInventoriesService } from './room-inventories.service.js';
import { MAX_ROOM_INVENTORY_RANGE_DAYS } from './room-inventory.constants.js';

// The Partner inventory controller owns /hotels/:hotelId/rooms/:roomId/inventories,
// so public availability lives under its own read-only prefix.
@ApiTags('Public Room Availability')
@Public()
@Controller('public/hotels/:hotelId/rooms/:roomId/availability')
export class PublicRoomAvailabilityController {
  constructor(
    private readonly roomInventoriesService: RoomInventoriesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Read daily availability of an active room type',
    description:
      'Only approved, non-deleted hotels and active room types are exposed. Missing inventory ' +
      'dates are reported as unavailable (bookable_rooms = 0), never as unlimited availability. ' +
      'reserved_rooms is not exposed publicly.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'roomId', description: 'Room type UUID', format: 'uuid' })
  @ApiQuery({
    name: 'start_date',
    required: true,
    example: '2026-12-10',
    description: 'First requested night (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'end_date',
    required: true,
    example: '2026-12-20',
    description:
      `Last requested night (YYYY-MM-DD), inclusive. The range cannot exceed ` +
      `${MAX_ROOM_INVENTORY_RANGE_DAYS} days.`,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Daily availability for the requested inclusive range',
    type: PublicRoomAvailabilityResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid or inverted date range, or range too large',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not approved or room type not publicly available',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Query() query: QueryPublicAvailabilityDto,
  ) {
    return this.roomInventoriesService.findPublicAvailability(
      hotelId,
      roomId,
      query,
    );
  }
}
