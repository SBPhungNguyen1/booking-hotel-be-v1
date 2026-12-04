import {
  Body,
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
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { InitiatePaymentDto } from './dto/initiate-payment.dto.js';
import { PaymentInitiationResponseDto } from './dto/payment-initiation-response.dto.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER, RoleEnum.ADMIN)
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('bookings/:bookingId/payments')
  @Roles(RoleEnum.CUSTOMER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Initiate a payment for an owned pending booking (CUSTOMER only)',
    description:
      'The amount and currency always come from the booking. CASH confirms the booking at the hotel and leaves the payment PENDING until collection. ' +
      'STRIPE and MOMO return a hosted payment URL and keep the booking PENDING until a verified callback confirms it.',
  })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiBody({ type: InitiatePaymentDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Payment attempt with a hosted URL for online providers',
    type: PaymentInitiationResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The booking is not payable, expired, the method is unsupported, or the provider is disabled',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'A pending or successful payment already exists',
  })
  initiate(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: InitiatePaymentDto,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.initiatePayment(
      bookingId,
      dto,
      request.user,
    );
  }

  @Get('bookings/:bookingId/payments')
  @ApiOperation({
    summary: 'List payment attempts of an owned booking',
    description:
      'Customers can only read payments for their own bookings. Payment attempts are created by internal workflows only.',
  })
  @ApiParam({ name: 'bookingId', description: 'Booking UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment attempts ordered newest first',
    type: [PaymentResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  findByBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.findForBooking(bookingId, request.user);
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'Get one payment owned by the authenticated customer' })
  @ApiParam({ name: 'id', description: 'Payment UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment attempt',
    type: PaymentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Payment not found or not owned by the customer',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.paymentsService.findOne(id, request.user);
  }
}
