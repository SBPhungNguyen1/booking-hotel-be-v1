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
import { BookingItemsService } from './booking-items.service.js';
import { BookingItemResponseDto } from './dto/booking-item-response.dto.js';

@ApiTags('Booking Items')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER, RoleEnum.ADMIN)
@Controller('bookings/:bookingId/items')
export class BookingItemsController {
  constructor(private readonly bookingItemsService: BookingItemsService) {}

  @Get()
  @ApiOperation({
    summary: 'List items of an owned booking',
    description:
      'Read-only. Booking items are created only by the booking workflow and cannot be modified independently.',
  })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking items with their nightly snapshots',
    type: [BookingItemResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  findAll(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingItemsService.findByBooking(bookingId, request.user);
  }

  @Get(':itemId')
  @ApiOperation({ summary: 'Get one item of an owned booking' })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiParam({ name: 'itemId', description: 'Booking item UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking item with its nightly snapshots',
    type: BookingItemResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking or item not found for the authenticated customer',
  })
  findOne(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingItemsService.findOne(
      bookingId,
      itemId,
      request.user,
    );
  }
}
