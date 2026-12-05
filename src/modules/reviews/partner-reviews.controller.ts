import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { ReviewQueryDto } from './dto/review-query.dto.js';
import { ReviewDetailResponseDto } from './dto/review-response.dto.js';
import { ReviewReplyDto } from './dto/review-reply.dto.js';
import { ReviewsService } from './reviews.service.js';

// Every route is scoped to hotels owned by the authenticated partner, resolved
// from Review -> Hotel -> Partner. Another partner's review is reported as 404.
@ApiTags('Partner Reviews')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('partner')
export class PartnerReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get('hotels/:hotelId/reviews')
  @ApiOperation({
    summary: "List reviews of one of the partner's hotels",
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated reviews in data.items with data.meta',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not owned by this partner',
  })
  findByHotel(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Query() query: ReviewQueryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.findPartnerByHotel(
      hotelId,
      query,
      request.user,
    );
  }

  @Get('reviews/:id')
  @ApiOperation({ summary: 'Get one review of an owned hotel' })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review details',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found or not owned by this partner',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.findPartnerOne(id, request.user);
  }

  @Patch('reviews/:id/reply')
  @ApiOperation({
    summary: 'Create or update the public reply to a review',
    description:
      'The reply is trimmed and must not be empty. replied_at is set to the server time. ' +
      'Rating, comment and associations cannot be changed by a partner.',
  })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiBody({ type: ReviewReplyDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reply saved and visible in public hotel reviews',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The reply is empty or too long',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found or not owned by this partner',
  })
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewReplyDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.reply(id, dto, request.user);
  }
}
