import { ApiProperty } from '@nestjs/swagger';

export interface RatingDistribution {
  '1': number;
  '2': number;
  '3': number;
  '4': number;
  '5': number;
}

export interface HotelRatingSummary {
  hotel_id: string;
  average_rating: number;
  total_reviews: number;
  rating_distribution: RatingDistribution;
}

export interface HotelRatingAggregate {
  average_rating: number;
  total_reviews: number;
}

export class HotelRatingSummaryDto {
  @ApiProperty({ format: 'uuid' })
  hotel_id!: string;

  @ApiProperty({
    example: 4.6,
    description: 'Average of all public reviews, rounded to two decimals',
  })
  average_rating!: number;

  @ApiProperty({ example: 125 })
  total_reviews!: number;

  @ApiProperty({
    example: { 1: 3, 2: 5, 3: 12, 4: 30, 5: 75 },
    description: 'Review count per rating value',
  })
  rating_distribution!: RatingDistribution;
}
