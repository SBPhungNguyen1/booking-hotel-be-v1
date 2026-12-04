import {
  Body,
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
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BookingsService } from './bookings.service.js';
import { BookingQuoteResponseDto } from './dto/booking-quote-response.dto.js';
import { BookingResponseDto } from './dto/booking-response.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { QuoteBookingDto } from './dto/quote-booking.dto.js';

@ApiTags('Bookings')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER)
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a booking (CUSTOMER only)',
    description:
      'The customer comes from the verified JWT. Inventory is reserved for every occupied night in one transaction; ' +
      'booking items, nightly price snapshots and the initial status history are created together.',
  })
  @ApiBody({ type: CreateBookingDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Booking created with items, nights, payments and status history',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid dates, past check-in, occupancy mismatch, ineligible hotel/room type or unavailable inventory',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user is not a customer',
  })
  create(
    @Body() createBookingDto: CreateBookingDto,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.create(createBookingDto, request.user);
  }

  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Preview the price and availability of a stay (CUSTOMER only)',
    description:
      'Prices come from room inventory for every occupied night. The quote never reserves rooms; ' +
      'booking creation revalidates inventory and prices inside its transaction.',
  })
  @ApiBody({ type: QuoteBookingDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Nightly breakdown, subtotal, discount and total',
    type: BookingQuoteResponseDto,
  })
  quote(@Body() quoteBookingDto: QuoteBookingDto) {
    return this.bookingsService.quote(quoteBookingDto);
  }

  // Declared before :id so "my" is not parsed as a booking id.
  @Get('my')
  @ApiOperation({ summary: "List the authenticated customer's bookings" })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated bookings with items and nightly snapshots, returned in data.items with data.meta',
  })
  findMy(
    @Query() query: QueryBookingDto,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.findMyBookings(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one booking owned by the authenticated customer' })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking with items, nights, payments and status history',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.findOne(id, request.user);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel an eligible booking',
    description:
      'Only PENDING or CONFIRMED bookings whose check-in has not passed can be cancelled. ' +
      'Inventory is released from persisted nightly snapshots exactly once, in the same transaction.',
  })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking cancelled and inventory released',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The booking status is not cancellable or check-in has passed',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.cancel(id, request.user);
  }
}
