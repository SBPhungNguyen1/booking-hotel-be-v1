import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { QueryAdminHotelDto } from './dto/query-admin-hotel.dto.js';
import { QueryHotelDetailDto } from './dto/query-hotel-detail.dto.js';
import { RejectHotelDto } from './dto/reject-hotel.dto.js';
import { HotelEntity } from './entities/hotel.entity.js';
import { HotelsService } from './hotels.service.js';

@ApiTags('Admin Hotels')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/hotels')
export class AdminHotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  @Get()
  @ApiOperation({ summary: 'List hotels for moderation (ADMIN only)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated hotels with moderation fields, returned in data.items with data.meta',
    type: HotelEntity,
  })
  findAll(@Query() query: QueryAdminHotelDto, @Req() request: RequestWithUser) {
    return this.hotelsService.adminFindAll(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get hotel moderation details (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel with moderation details',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryHotelDetailDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.adminFindOne(
      id,
      request.user,
      query.include === 'images',
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a pending hotel (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel approved',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in PENDING_APPROVAL status or its information is incomplete',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found',
  })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.approve(id, request.user);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending hotel (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiBody({ type: RejectHotelDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel rejected',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'A rejection reason is required or the hotel is not in PENDING_APPROVAL status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found',
  })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectHotelDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.reject(id, dto, request.user);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend an approved hotel (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel suspended',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in APPROVED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found',
  })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.suspend(id, request.user);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore a suspended hotel (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel restored to APPROVED',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in SUSPENDED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found',
  })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.restore(id, request.user);
  }
}
