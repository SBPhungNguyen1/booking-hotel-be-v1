import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Partner Payments')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('partner/bookings')
export class PartnerCashController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get(':bookingId/payments')
  @ApiOperation({
    summary: "List payments of a booking belonging to the partner's hotels",
  })
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment attempts ordered newest first',
    type: [PaymentResponseDto],
  })
  findByBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.findForBooking(bookingId, request.user);
  }

  @Post(':bookingId/payments/:paymentId/confirm-cash')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record actual cash collection for an eligible booking',
    description:
      'Only CASH payments of a confirmed booking owned by the partner can be collected. The call is idempotent.',
  })
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiParam({ name: 'paymentId', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment marked successful with the collecting user and time',
    type: PaymentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Not a pending CASH payment or the booking is not collectable',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The requester is not a partner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking or payment not found for this partner',
  })
  confirmCash(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.confirmCashCollection(
      bookingId,
      paymentId,
      request.user,
    );
  }
}

@ApiTags('Admin Payments')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/bookings')
export class AdminCashController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get(':bookingId/payments')
  @ApiOperation({
    summary: 'List payments of any booking (ADMIN only)',
    description:
      'Admins can read the payment attempts of any booking. No partner ownership check applies. Results are ordered newest first.',
  })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment attempts ordered newest first',
    type: [PaymentResponseDto],
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Not an admin' })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found',
  })
  findByBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.findForBookingAsAdmin(bookingId, request.user);
  }

  @Post(':bookingId/payments/:paymentId/confirm-cash')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record actual cash collection for any eligible booking',
    description:
      'Admin can collect an eligible CASH payment of a confirmed booking. The call is idempotent.',
  })
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiParam({ name: 'paymentId', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment marked successful with the collecting user and time',
    type: PaymentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Not a pending CASH payment or the booking is not collectable',
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  confirmCash(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.confirmCashCollection(
      bookingId,
      paymentId,
      request.user,
    );
  }
}
