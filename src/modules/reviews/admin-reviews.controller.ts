import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { AdminReviewQueryDto } from './dto/admin-review-query.dto.js';
import { ReviewDetailResponseDto } from './dto/review-response.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('Admin Reviews')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'List reviews for moderation (ADMIN only)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated reviews with optional hotel, customer, partner, rating and search filters',
  })
  findAll(
    @Query() query: AdminReviewQueryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.adminFindAll(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get review details for moderation (ADMIN only)' })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review details',
    type: ReviewDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.adminFindOne(id, request.user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Soft delete an inappropriate review (ADMIN only)',
    description:
      'The schema has no moderation columns, so moderation uses the same soft-delete convention as the rest of the API.',
  })
  @ApiParam({ name: 'id', description: 'Review UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review soft deleted and excluded from public results',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.reviewsService.adminRemove(id, request.user);
  }
}
