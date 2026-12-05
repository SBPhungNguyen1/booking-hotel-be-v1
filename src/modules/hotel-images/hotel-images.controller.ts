import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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

import { OptionalAuth } from '../../common/decorators/optional-auth.decorator.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type {
  RequestWithOptionalUser,
  RequestWithUser,
} from '../../common/types/request-with-user.type.js';
import { CreateHotelImageDto } from './dto/create-hotel-image.dto.js';
import { HotelImageResponseDto } from './dto/hotel-image-response.dto.js';
import { UpdateHotelImageDto } from './dto/update-hotel-image.dto.js';
import { HotelImagesService } from './hotel-images.service.js';

@ApiTags('Hotel Images')
@Controller('hotels/:hotelId/images')
export class HotelImagesController {
  constructor(private readonly hotelImagesService: HotelImagesService) {}

  @OptionalAuth()
  @Get()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List images of a hotel',
    description:
      'Anonymous visitors and customers only see images of an APPROVED hotel. ' +
      'A partner can also list images of a hotel they own in any lifecycle status, ' +
      'and an administrator can list images of any hotel, including hotels under moderation. ' +
      'Authentication is optional: provide a bearer token to receive the elevated view.',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Images ordered by display_order ascending',
    type: [HotelImageResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description:
      'Hotel not found, or it is not approved and the caller does not own it',
  })
  findAll(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Req() request: RequestWithOptionalUser,
  ) {
    return this.hotelImagesService.findAll(hotelId, request.user);
  }

  @Post()
  @Roles(RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Add an image to a hotel (PARTNER owner or ADMIN only)',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiBody({ type: CreateHotelImageDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Image added',
    type: HotelImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid image URL, thumbnail flag or display order',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user cannot manage this hotel',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found for the authenticated partner',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Another image is already the hotel thumbnail',
  })
  create(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Body() createHotelImageDto: CreateHotelImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelImagesService.create(
      hotelId,
      createHotelImageDto,
      request.user,
    );
  }

  @Patch(':imageId')
  @Roles(RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update image URL or display order (PARTNER owner or ADMIN only)',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Image UUID', format: 'uuid' })
  @ApiBody({ type: UpdateHotelImageDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Image updated',
    type: HotelImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid image URL or display order',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user cannot manage this hotel',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or image not found for the authenticated partner',
  })
  update(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body() updateHotelImageDto: UpdateHotelImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelImagesService.update(
      hotelId,
      imageId,
      updateHotelImageDto,
      request.user,
    );
  }

  @Patch(':imageId/thumbnail')
  @Roles(RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Set an image as the hotel thumbnail (PARTNER owner or ADMIN only)',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Image UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Image set as the hotel thumbnail',
    type: HotelImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user cannot manage this hotel',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or image not found for the authenticated partner',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'A concurrent thumbnail change won the race',
  })
  setThumbnail(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelImagesService.setThumbnail(hotelId, imageId, request.user);
  }

  @Delete(':imageId')
  @Roles(RoleEnum.PARTNER, RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete a hotel image (PARTNER owner or ADMIN only)',
  })
  @ApiParam({ name: 'hotelId', description: 'Hotel UUID', format: 'uuid' })
  @ApiParam({ name: 'imageId', description: 'Image UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Image deleted; the image with the smallest display_order is promoted when the deleted image was the thumbnail',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user cannot manage this hotel',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel or image not found for the authenticated partner',
  })
  remove(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.hotelImagesService.remove(hotelId, imageId, request.user);
  }
}
