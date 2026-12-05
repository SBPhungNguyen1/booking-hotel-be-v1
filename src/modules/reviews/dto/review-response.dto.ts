import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { ReviewEntity } from '../entities/review.entity.js';

export class ReviewCustomerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    example: 'Nguyen P.',
    nullable: true,
    description:
      'Shortened display name. Email, phone and full name are never exposed.',
  })
  display_name!: string | null;

  @ApiProperty({ example: 'https://example.com/avatar.jpg', nullable: true })
  avatar_url!: string | null;
}

export class PublicReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  rating!: number;

  @ApiProperty({ example: 'Excellent hotel and friendly staff.', nullable: true })
  comment!: string | null;

  @ApiProperty({ type: ReviewCustomerDto })
  customer!: ReviewCustomerDto;

  @ApiProperty({
    example: 'Thank you for your feedback.',
    nullable: true,
  })
  partner_reply!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  replied_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;
}

export class ReviewHotelDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Sunrise Hotel' })
  name!: string;
}

export class ReviewDetailResponseDto extends PublicReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  booking_id!: string;

  @ApiProperty({ format: 'uuid' })
  customer_id!: string;

  @ApiProperty({ format: 'uuid' })
  hotel_id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;

  @ApiPropertyOptional({ type: ReviewHotelDto })
  hotel?: ReviewHotelDto;
}

interface ReviewCustomerView {
  id?: string;
  full_name?: string | null;
  avatar_url?: string | null;
}

type ReviewWithCustomer = ReviewEntity & {
  customer?: ReviewCustomerView | null;
  hotel?: { id: string; name: string } | null;
};

// Booking.com-like display: first name followed by the last name initial.
// Nothing is invented: a customer without a name has no display name.
export function formatReviewCustomerName(
  fullName?: string | null,
): string | null {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return null;
  }

  if (parts.length === 1) {
    return parts[0];
  }

  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function toCustomer(review: ReviewWithCustomer): ReviewCustomerDto {
  const customer = review.customer;

  return {
    id: customer?.id ?? review.customer_id,
    display_name: formatReviewCustomerName(customer?.full_name),
    avatar_url: customer?.avatar_url ?? null,
  };
}

export function toPublicReviewResponse(
  review: ReviewWithCustomer,
): PublicReviewResponseDto {
  return {
    id: review.id,
    rating: review.rating,
    comment: review.comment,
    customer: toCustomer(review),
    partner_reply: review.partner_reply,
    replied_at: review.replied_at,
    created_at: review.created_at,
  };
}

export function toReviewDetailResponse(
  review: ReviewWithCustomer,
): ReviewDetailResponseDto {
  const publicResponse = toPublicReviewResponse(review);
  const response: ReviewDetailResponseDto = {
    id: publicResponse.id,
    rating: publicResponse.rating,
    comment: publicResponse.comment,
    customer: publicResponse.customer,
    partner_reply: publicResponse.partner_reply,
    replied_at: publicResponse.replied_at,
    created_at: publicResponse.created_at,
    booking_id: review.booking_id,
    customer_id: review.customer_id,
    hotel_id: review.hotel_id,
    updated_at: review.updated_at,
  };

  if (review.hotel) {
    response.hotel = { id: review.hotel.id, name: review.hotel.name };
  }

  return response;
}
