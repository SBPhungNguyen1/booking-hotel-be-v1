import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { Public } from '../../common/decorators/public.decorator.js';
import { PaymentMethod } from '../../common/enums/payment.enum.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@Public()
@Controller('payments/stripe')
export class StripeWebhookController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // Stripe signs the raw request body. The service verifies the signature
  // before any state change, and duplicate deliveries are idempotent.
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stripe Checkout webhook (called by Stripe)',
    description:
      'Verifies the Stripe signature over the raw body, validates amount and currency, and confirms the booking only for a verified paid session.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Event received' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid signature, invalid payload or amount mismatch',
  })
  stripe(@Req() request: RawBodyRequest<Request>) {
    const rawBody = request.rawBody;

    if (!rawBody) {
      throw new BadRequestException(
        'The raw request body is required to verify the Stripe signature',
      );
    }

    return this.paymentsService.handleProviderCallback(
      PaymentMethod.STRIPE,
      rawBody,
      request.headers,
    );
  }
}

@ApiTags('Payments')
@Public()
@Controller('payments/momo')
export class MomoCallbackController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // MoMo IPN. The service verifies the MoMo signature over the documented
  // field order before any state change.
  @Post('callback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'MoMo IPN callback (called by MoMo)',
    description:
      'Verifies the MoMo signature, validates order, amount and transaction reference, and confirms the booking only for a verified successful result.',
  })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'IPN received' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid signature, invalid payload or amount mismatch',
  })
  momo(@Req() request: RawBodyRequest<Request>) {
    const rawBody = request.rawBody;

    if (!rawBody) {
      throw new BadRequestException(
        'The raw request body is required to verify the MoMo signature',
      );
    }

    return this.paymentsService.handleProviderCallback(
      PaymentMethod.MOMO,
      rawBody,
      request.headers,
    );
  }
}
