import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { CreateReviewDto } from './dto/create-review.dto.js';
import { ReviewQueryDto } from './dto/review-query.dto.js';
import { ReviewDetailResponseDto } from './dto/review-response.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('Reviews')
@ApiBearerAuth()
@Roles(RoleEnum.CUSTOMER)
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a review for a completed stay (CUSTOMER only)',
    description:
      'The customer comes from the verified JWT and the hotel is derived from the booking room types. ' +
      'The booking must belong to the customer, be COMPLETED, have passed check-out, and not already be reviewed.',
  })
  @ApiBody({ type: CreateReviewDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Review created',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The booking is not completed, check-out has not passed, or its hotel cannot be resolved',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'The booking has already been reviewed',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user is not a customer',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Booking not found or not owned by the customer',
  })
  create(
    @Body() createReviewDto: CreateReviewDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.create(createReviewDto, request.user);
  }

  // Declared before :id so "my" is not parsed as a review id.
  @Get('my')
  @ApiOperation({ summary: "List the authenticated customer's reviews" })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated reviews, returned in data.items with data.meta',
  })
  findMy(
    @Query() query: ReviewQueryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.findMy(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: "Get one of the customer's own reviews" })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review with customer summary and hotel reference',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found or not owned by the customer',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.findOne(id, request.user);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update the rating or comment of an own review',
    description:
      'Only rating and comment are mutable. Booking, hotel, customer and partner reply cannot be changed by a customer.',
  })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiBody({ type: UpdateReviewDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review updated',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid rating or comment',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found or not owned by the customer',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateReviewDto: UpdateReviewDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.update(id, updateReviewDto, request.user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Soft delete an own review',
    description:
      'The review disappears from public listings and rating aggregates. ' +
      'Because booking_id stays uniquely indexed, a deleted review cannot be replaced for the same booking.',
  })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review soft deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found or not owned by the customer',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.remove(id, request.user);
  }
}
