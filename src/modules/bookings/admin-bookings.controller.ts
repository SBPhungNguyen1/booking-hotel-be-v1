import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { BookingResponseDto } from './dto/booking-response.dto.js';
import { QueryAdminBookingDto } from './dto/query-admin-booking.dto.js';
import { UpdateAdminBookingStatusDto } from './dto/update-admin-booking-status.dto.js';

@ApiTags('Admin Bookings')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'List bookings for administration (ADMIN only)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated bookings with optional customer, hotel, status and check-in filters',
  })
  findAll(
    @Query() query: QueryAdminBookingDto,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.adminFindAll(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking details for administration (ADMIN only)' })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking with items, nights, payments and status history',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.adminFindOne(id, request.user);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Apply a permitted administrative status transition',
    description:
      'Only CANCELLED and COMPLETED are accepted, with a required reason. A booking with a successful payment cannot be cancelled because refunds are out of scope. Every change is recorded in status history.',
  })
  @ApiParam({ name: 'id', description: 'Booking UUID', format: 'uuid' })
  @ApiBody({ type: UpdateAdminBookingStatusDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Booking status changed and history recorded',
    type: BookingResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid transition, missing reason, or a payment already succeeded',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found',
  })
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminBookingStatusDto,
    @Req() request: RequestWithUser,
  ) {
    return this.bookingsService.adminChangeStatus(id, dto, request.user);
  }
}
