import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { ReviewQueryDto } from './dto/review-query.dto.js';
import { HotelRatingSummaryDto } from './dto/review-summary.dto.js';
import { ReviewsService } from './reviews.service.js';

// Reviews of approved hotels are public. Hidden, suspended or deleted hotels
// return 404 exactly like the rest of the public hotel API.
@ApiTags('Public Hotel Reviews')
@Public()
@Controller('hotels')
export class PublicHotelReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get(':hotelId/reviews/summary')
  @ApiOperation({
    summary: 'Get the rating summary of an approved hotel',
    description:
      'Average rating, total review count and rating distribution are aggregated in the database.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Rating summary; zero values when the hotel has no reviews',
    type: HotelRatingSummaryDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  getSummary(@Param('hotelId', ParseUUIDPipe) hotelId: string) {
    return this.reviewsService.getHotelSummary(hotelId);
  }

  @Get(':hotelId/reviews')
  @ApiOperation({
    summary: 'List public reviews of an approved hotel',
    description:
      'Supports pagination, rating filter, comment search and sorting by created_at or rating. ' +
      'Only a shortened customer display name and avatar are exposed.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated public reviews in data.items with data.meta',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Query() query: ReviewQueryDto,
  ) {
    return this.reviewsService.findPublicByHotel(hotelId, query);
  }
}
