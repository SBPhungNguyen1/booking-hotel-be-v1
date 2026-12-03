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
  Put,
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
import { CreateHotelDto } from './dto/create-hotel.dto.js';
import { QueryHotelDetailDto } from './dto/query-hotel-detail.dto.js';
import { QueryPartnerHotelDto } from './dto/query-partner-hotel.dto.js';
import { UpdateHotelAmenitiesDto } from './dto/update-hotel-amenities.dto.js';
import { UpdateHotelDto } from './dto/update-hotel.dto.js';
import { HotelEntity } from './entities/hotel.entity.js';
import { HotelsService } from './hotels.service.js';

@ApiTags('Hotels')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('hotels')
export class HotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a hotel (PARTNER only)' })
  @ApiBody({ type: CreateHotelDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Hotel created as a draft',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The authenticated user has no partner profile',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'An active hotel already uses this slug',
  })
  create(
    @Body() createHotelDto: CreateHotelDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.create(createHotelDto, request.user);
  }

  @Get('my')
  @ApiOperation({ summary: "List the authenticated partner's hotels" })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated hotels, returned in data.items with data.meta',
    type: HotelEntity,
  })
  findMine(
    @Query() query: QueryPartnerHotelDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.findMine(query, request.user);
  }

  @Get('my/:id')
  @ApiOperation({ summary: "Get one of the authenticated partner's hotels" })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel with amenities',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  findMineOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryHotelDetailDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.findMineOne(
      id,
      request.user,
      query.include === 'images',
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a draft or rejected hotel (PARTNER only)',
  })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateHotelDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel updated',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in DRAFT or REJECTED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'An active hotel already uses this slug',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateHotelDto: UpdateHotelDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.update(id, updateHotelDto, request.user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft delete a draft or rejected hotel' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel deleted',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in DRAFT or REJECTED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.remove(id, request.user);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit a draft or rejected hotel for approval' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel submitted for approval',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'The hotel is not in DRAFT or REJECTED status, or required information is missing',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.submit(id, request.user);
  }

  @Post(':id/cancel-submission')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a pending hotel submission' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel submission cancelled and returned to DRAFT',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in PENDING_APPROVAL status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  cancelSubmission(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.cancelSubmission(id, request.user);
  }

  @Put(':id/amenities')
  @ApiOperation({ summary: 'Replace all amenities of a hotel (PARTNER only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateHotelAmenitiesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel amenities replaced',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid amenity IDs, duplicate IDs, deleted amenities, deleted categories, or the hotel is not editable',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  replaceAmenities(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHotelAmenitiesDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.replaceAmenities(id, dto, request.user);
  }

  @Post(':id/amenities')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add amenities to a hotel (PARTNER only)' })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateHotelAmenitiesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel amenities added',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid amenity IDs, duplicate IDs, deleted amenities, deleted categories, or the hotel is not editable',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  addAmenities(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHotelAmenitiesDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.addAmenities(id, dto, request.user);
  }

  @Delete(':id/amenities/:amenityId')
  @ApiOperation({
    summary: 'Remove one amenity association from a hotel (PARTNER only)',
  })
  @ApiParam({
    name: 'id',
    description: 'Hotel UUID',
    format: 'uuid',
  })
  @ApiParam({
    name: 'amenityId',
    description: 'Amenity UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hotel amenity association removed',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The hotel is not in DRAFT or REJECTED status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or hotel amenity association not found',
  })
  removeAmenity(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('amenityId', ParseUUIDPipe) amenityId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelsService.removeAmenity(id, amenityId, request.user);
  }
}
