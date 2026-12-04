import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { IsIn } from 'class-validator';

import { PaymentMethod } from '../../../common/enums/payment.enum.js';

// The amount is deliberately absent: it always comes from the booking.
export const PUBLIC_PAYMENT_METHODS = [
  PaymentMethod.CASH,
  PaymentMethod.STRIPE,
  PaymentMethod.MOMO,
];

export class InitiatePaymentDto {
  @IsIn([...PUBLIC_PAYMENT_METHODS], {
    message: i18nValidationMessage('validation.isIn'),
  })
  @ApiProperty({
    enum: [...PUBLIC_PAYMENT_METHODS],
    example: 'CASH',
    description: 'CASH is paid at the hotel; STRIPE and MOMO open a gateway session',
  })
  payment_method!: PaymentMethod;
}
