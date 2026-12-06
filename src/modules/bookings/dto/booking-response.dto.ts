import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { BookingStatus } from '../../../common/enums/booking.enum.js';
import { PaymentStatus } from '../../../common/enums/payment.enum.js';
import { BookingItemResponseDto } from '../../booking-items/dto/booking-item-response.dto.js';
import type { CancellationPolicySnapshot } from '../../cancellation-policies/cancellation-policy.types.js';
import { PaymentResponseDto } from '../../payments/dto/payment-response.dto.js';
import type { PaymentEntity } from '../../payments/entities/payment.entity.js';
import { BookingStatusHistoryResponseDto } from './booking-status-history-response.dto.js';
import type { BookingStatusHistoryEntity } from '../entities/booking-status-history.entity.js';
import type { BookingEntity } from '../entities/booking.entity.js';

export interface BookingResponseOptions {
  payments?: PaymentEntity[];
  statusHistory?: BookingStatusHistoryEntity[];
}

export class BookingResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'BK-A1B2C3D4E5F6' })
  booking_code!: string;

  @ApiProperty({ format: 'uuid' })
  customer_id!: string;

  @ApiProperty({ enum: BookingStatus })
  status!: BookingStatus;

  @ApiProperty({ example: '2026-12-10' })
  check_in_date!: string;

  @ApiProperty({ example: '2026-12-13' })
  check_out_date!: string;

  @ApiProperty({ example: 2 })
  adults!: number;

  @ApiProperty({ example: 0 })
  children!: number;

  @ApiProperty({ example: 'Nguyen Van A' })
  guest_name!: string;

  @ApiProperty({ example: 'guest@example.com' })
  guest_email!: string;

  @ApiProperty({ example: '0901234567' })
  guest_phone!: string;

  @ApiProperty({ example: '4500000.00' })
  subtotal!: string;

  @ApiProperty({ example: '0.00' })
  discount_amount!: string;

  @ApiProperty({ example: '4500000.00' })
  total_amount!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: 'Late check-in', nullable: true })
  special_requests!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expires_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmed_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelled_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completed_at!: Date | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description:
      'Cancellation policy whose rules were snapshotted when the booking was created.',
  })
  cancellation_policy_id!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'Immutable copy of the policy at booking creation. It is never changed retroactively.',
  })
  cancellation_policy_snapshot!: CancellationPolicySnapshot | null;

  @ApiProperty({
    example: 'Booking cancelled by customer',
    nullable: true,
  })
  cancellation_reason!: string | null;

  @ApiProperty({
    example: '50.00',
    description: 'Part of the remaining captured amount that is not refunded.',
  })
  cancellation_fee!: string;

  @ApiProperty({
    example: '100.00',
    description:
      'Amount refundable from the remaining captured payments under the booking policy snapshot.',
  })
  refundable_amount!: string;

  @ApiProperty({
    enum: PaymentStatus,
    nullable: true,
    description:
      'SUCCESS when any attempt succeeded, otherwise the status of the newest attempt',
  })
  payment_status?: PaymentStatus | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;

  @ApiProperty({ type: [BookingItemResponseDto] })
  items!: BookingItemResponseDto[];

  @ApiPropertyOptional({ type: [PaymentResponseDto] })
  payments?: PaymentResponseDto[];

  @ApiPropertyOptional({ type: [BookingStatusHistoryResponseDto] })
  status_history?: BookingStatusHistoryResponseDto[];

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'object' },
    example: [{ id: 'uuid', name: 'Sunrise Hotel' }],
    description:
      'Hotels referenced by the booking, when the room type relation is loaded',
  })
  hotels?: { id: string; name: string }[];

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'object' },
    example: [{ id: 'uuid', business_name: 'Sunrise Hotels' }],
    description:
      'Partners that own the referenced hotels, when the relation is loaded',
  })
  partners?: { id: string; business_name: string }[];

  static fromEntity(
    booking: BookingEntity,
    options: BookingResponseOptions = {},
  ): BookingResponseDto {
    const response: BookingResponseDto = {
      id: booking.id,
      booking_code: booking.booking_code,
      customer_id: booking.customer_id,
      status: booking.status,
      check_in_date: booking.check_in_date,
      check_out_date: booking.check_out_date,
      adults: booking.adults,
      children: booking.children,
      guest_name: booking.guest_name,
      guest_email: booking.guest_email,
      guest_phone: booking.guest_phone,
      subtotal: booking.subtotal,
      discount_amount: booking.discount_amount,
      total_amount: booking.total_amount,
      currency: booking.currency,
      special_requests: booking.special_requests,
      expires_at: booking.expires_at,
      confirmed_at: booking.confirmed_at,
      cancelled_at: booking.cancelled_at,
      completed_at: booking.completed_at ?? null,
      cancellation_policy_id: booking.cancellation_policy_id ?? null,
      cancellation_policy_snapshot:
        booking.cancellation_policy_snapshot ?? null,
      cancellation_reason: booking.cancellation_reason ?? null,
      cancellation_fee: booking.cancellation_fee ?? '0.00',
      refundable_amount: booking.refundable_amount ?? '0.00',
      created_at: booking.created_at,
      updated_at: booking.updated_at,
      items: (booking.items ?? [])
        .slice()
        .sort(
          (left, right) =>
            left.created_at.getTime() - right.created_at.getTime() ||
            left.id.localeCompare(right.id),
        )
        .map((item) => BookingItemResponseDto.fromEntity(item)),
    };

    if (options.payments) {
      const payments = options.payments
        .slice()
        .sort(
          (left, right) =>
            right.created_at.getTime() - left.created_at.getTime(),
        );

      response.payments = payments.map((payment) =>
        PaymentResponseDto.fromEntity(payment),
      );

      const success = payments.find(
        (payment) => payment.status === PaymentStatus.SUCCESS,
      );
      response.payment_status = success
        ? PaymentStatus.SUCCESS
        : ((payments[0]?.status as PaymentStatus | undefined) ?? null);
    }

    if (options.statusHistory) {
      response.status_history = options.statusHistory.map((history) =>
        BookingStatusHistoryResponseDto.fromEntity(history),
      );
    }

    const hotels = new Map<string, string>();
    const partners = new Map<string, string>();

    for (const item of booking.items ?? []) {
      const hotel = item.room_type?.hotel;

      if (hotel) {
        hotels.set(hotel.id, hotel.name);

        if (hotel.partner) {
          partners.set(hotel.partner.id, hotel.partner.business_name);
        }
      }
    }

    if (hotels.size > 0) {
      response.hotels = [...hotels.entries()].map(([id, name]) => ({
        id,
        name,
      }));
    }

    if (partners.size > 0) {
      response.partners = [...partners.entries()].map(
        ([id, business_name]) => ({ id, business_name }),
      );
    }

    return response;
  }
}
