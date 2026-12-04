import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { BookingsService } from './bookings.service.js';
import { BookingResponseDto } from './dto/booking-response.dto.js';
import { QueryPartnerBookingDto } from './dto/query-partner-booking.dto.js';

// Every route is scoped to hotels owned by the authenticated partner. Another
// partner's booking is reported as 404 so ownership is never disclosed.
@ApiTags('Partner Bookings')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('partner/bookings')
export class PartnerBookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @ApiOperation({
    summary: "List bookings belonging to the partner's hotels",
    description:
      'Supports booking status, payment status, booking code, check-in range and an optional owned hotel filter.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated bookings with items, nightly prices and payment status',
  })
  findAll(
    @Query() query: QueryPartnerBookingDto,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.partnerFindAll(query, request.user);
  }

  @Get(':id')
  @ApiOperation({
    summary: "Get one booking belonging to the partner's hotels",
  })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Booking with guest information, items, nights, payments and status history',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by this partner',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.partnerFindOne(id, request.user);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel an eligible booking of an owned hotel',
    description:
      'Paid bookings cannot be cancelled because refunds are out of scope. Inventory is released exactly once.',
  })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking cancelled and inventory released',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The booking is not cancellable, check-in has passed, or a payment already succeeded',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by this partner',
  })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.partnerCancel(id, request.user);
  }
}
