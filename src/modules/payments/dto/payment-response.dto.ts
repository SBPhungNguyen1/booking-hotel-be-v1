import { ApiProperty } from '@nestjs/swagger';

import type { PaymentEntity } from '../entities/payment.entity.js';

export class PaymentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  booking_id!: string;

  @ApiProperty({ example: '4500000.00' })
  amount!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: 'MOCK' })
  payment_method!: string;

  @ApiProperty({ example: 'PENDING' })
  status!: string;

  @ApiProperty({
    example: 'CASH',
    nullable: true,
    description: 'Provider that created this attempt.',
  })
  provider!: string | null;

  @ApiProperty({
    example: 'cs_test_a1b2',
    nullable: true,
    description: 'Provider session or order reference used for callback matching.',
  })
  provider_reference!: string | null;

  @ApiProperty({
    example: 'https://checkout.stripe.com/c/pay/cs_test_...',
    nullable: true,
    description: 'Hosted checkout URL or deeplink; null for CASH.',
  })
  payment_url!: string | null;

  @ApiProperty({
    example: 'GW-2026-000001',
    nullable: true,
    description: 'Provider transaction reference, when one exists.',
  })
  transaction_reference!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paid_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  failed_at!: Date | null;

  @ApiProperty({
    example: 'Cash not collected at the hotel counter',
    nullable: true,
  })
  failure_reason!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  collected_by_id!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  collected_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  static fromEntity(payment: PaymentEntity): PaymentResponseDto {
    return {
      id: payment.id,
      booking_id: payment.booking_id,
      amount: payment.amount,
      currency: payment.currency,
      payment_method: payment.payment_method,
      status: payment.status,
      provider: payment.provider ?? null,
      provider_reference: payment.provider_reference ?? null,
      payment_url: payment.payment_url ?? null,
      transaction_reference: payment.transaction_reference,
      paid_at: payment.paid_at,
      failed_at: payment.failed_at,
      failure_reason: payment.failure_reason ?? null,
      collected_by_id: payment.collected_by_id ?? null,
      collected_at: payment.collected_at ?? null,
      created_at: payment.created_at,
    };
  }
}
