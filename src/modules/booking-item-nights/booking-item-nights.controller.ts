import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BookingItemNightsService } from './booking-item-nights.service.js';
import { BookingItemNightResponseDto } from './dto/booking-item-night-response.dto.js';

@ApiTags('Booking Item Nights')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER, RoleEnum.ADMIN)
@Controller('bookings/:bookingId/items/:itemId/nights')
export class BookingItemNightsController {
  constructor(
    private readonly bookingItemNightsService: BookingItemNightsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List nightly price snapshots of an owned booking item',
    description:
      'Read-only. Historical nightly prices are immutable and are never recalculated from current inventory.',
  })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiParam({ name: 'itemId', description: 'Booking item UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Nightly snapshots ordered by stay_date',
    type: [BookingItemNightResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking or item not found for the authenticated customer',
  })
  findAll(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingItemNightsService.findByItem(
      bookingId,
      itemId,
      request.user,
    );
  }
}
