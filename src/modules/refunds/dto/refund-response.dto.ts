import { ApiProperty } from '@nestjs/swagger';

import { RefundStatus } from '../../../common/enums/refund.enum.js';
import type { RefundEntity } from '../entities/refund.entity.js';

export class RefundResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  payment_id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  booking_id!: string | null;

  @ApiProperty({ example: '4500000.00' })
  amount!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ enum: RefundStatus })
  status!: RefundStatus;

  @ApiProperty({ example: 'Booking cancelled by customer', nullable: true })
  reason!: string | null;

  @ApiProperty({
    example: 're_3Oa...',
    nullable: true,
    description:
      'Provider-side refund id, or the manual payout reference for a confirmed CASH refund.',
  })
  provider_refund_id!: string | null;

  @ApiProperty({ nullable: true })
  failure_reason!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  requested_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  processed_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  failed_at!: Date | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  processed_by_id!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;

  static fromEntity(refund: RefundEntity): RefundResponseDto {
    return {
      id: refund.id,
      payment_id: refund.payment_id,
      booking_id: refund.payment?.booking_id ?? null,
      amount: refund.amount,
      currency: refund.currency,
      status: refund.status as RefundStatus,
      reason: refund.reason ?? null,
      provider_refund_id: refund.provider_refund_id ?? null,
      failure_reason: refund.failure_reason ?? null,
      requested_at: refund.requested_at ?? null,
      processed_at: refund.processed_at ?? null,
      failed_at: refund.failed_at ?? null,
      processed_by_id: refund.processed_by_id ?? null,
      created_at: refund.created_at,
      updated_at: refund.updated_at,
    };
  }
}
