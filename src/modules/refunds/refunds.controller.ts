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
import { ConfirmRefundDto } from './dto/confirm-refund.dto.js';
import { QueryRefundDto } from './dto/query-refund.dto.js';
import { RefundResponseDto } from './dto/refund-response.dto.js';
import { RefundsService } from './refunds.service.js';

@ApiTags('Refunds')
@ApiBearerAuth()
@Controller()
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  @Get('refunds')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'List refunds (ADMIN only)',
    description:
      'Filter by status, payment or booking. Refund lifecycle rows are independent from the booking status.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated refunds in data.items with data.meta',
  })
  findAll(@Query() query: QueryRefundDto, @Req() request: RequestWithUser) {
    return this.refundsService.findAll(query, request.user);
  }

  @Get('bookings/:bookingId/refunds')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'List the refunds of an accessible booking',
    description:
      'Customers see their own refunds, partners see refunds of their hotels, and administrators see every refund.',
  })
  @ApiParam({ name: 'bookingId', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refunds ordered newest first',
    type: [RefundResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not accessible',
  })
  findByBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.refundsService.findForBooking(bookingId, request.user);
  }

  @Get('refunds/:id')
  @Roles(RoleEnum.CUSTOMER, RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'Get one refund accessible to the requester',
    description:
      'Unauthorized reads are reported as 404 so refund ids cannot be enumerated.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refund',
    type: RefundResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Refund not found or not accessible',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.refundsService.findOne(id, request.user);
  }

  @Post('refunds/:id/confirm')
  @Roles(RoleEnum.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a manual CASH refund payout (ADMIN only)',
    description:
      'Only CASH refunds can be confirmed manually. The administrator and the confirmation time are recorded, and a repeated confirmation is a safe no-op.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConfirmRefundDto, required: false })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refund marked successful with its audit fields',
    type: RefundResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The refund is not a pending CASH refund',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Refund not found',
  })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmRefundDto,
    @Req() request: RequestWithUser,
  ) {
    return this.refundsService.confirmManualRefund(
      id,
      request.user,
      dto?.manual_reference,
    );
  }

  @Post('refunds/:id/retry')
  @Roles(RoleEnum.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retry a failed refund (ADMIN only)',
    description:
      'Only pending or definitively failed refunds can be retried. A refund whose outcome is still unknown is never sent twice.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refund after the retry attempt',
    type: RefundResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The refund is successful or its outcome is still unknown',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Refund not found',
  })
  retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.refundsService.retryRefund(id, request.user);
  }

  @Post('refunds/:id/refresh')
  @Roles(RoleEnum.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reconcile an online refund with its provider (ADMIN only)',
    description:
      'Queries the provider for a processing refund, or starts a pending refund. A refund is never sent twice while its outcome is unknown.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refund after reconciliation',
    type: RefundResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The refund is manual, failed, or the provider cannot be queried',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Refund not found',
  })
  refresh(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.refundsService.refreshRefund(id, request.user);
  }
}
