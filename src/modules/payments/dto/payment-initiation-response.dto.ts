import { ApiProperty } from '@nestjs/swagger';

import type { PaymentMethod, PaymentStatus } from '../../../common/enums/payment.enum.js';

export class PaymentInitiationResponseDto {
  @ApiProperty({ format: 'uuid' })
  payment_id!: string;

  @ApiProperty({ example: 'CASH' })
  payment_method!: PaymentMethod;

  @ApiProperty({ example: 'PENDING' })
  status!: PaymentStatus;

  @ApiProperty({
    example: 'https://checkout.stripe.com/c/pay/cs_test_...',
    nullable: true,
    description:
      'Hosted checkout URL or deeplink for online providers; null for CASH',
  })
  payment_url!: string | null;
}
