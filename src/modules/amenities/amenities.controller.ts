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
  Query,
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
import { CreateAmenityDto } from './dto/create-amenity.dto.js';
import { QueryAmenityDto } from './dto/query-amenity.dto.js';
import { UpdateAmenityDto } from './dto/update-amenity.dto.js';
import { AmenityEntity } from './entities/amenity.entity.js';
import { AmenitiesService } from './amenities.service.js';

@ApiTags('Amenities')
@ApiBearerAuth()
@Controller('amenities')
export class AmenitiesController {
  constructor(private readonly amenitiesService: AmenitiesService) {}

  @Post()
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({ summary: 'Create an amenity (ADMIN only)' })
  @ApiBody({ type: CreateAmenityDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Amenity created',
    type: AmenityEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Category not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'An active amenity already uses this slug',
  })
  create(@Body() createAmenityDto: CreateAmenityDto) {
    return this.amenitiesService.create(createAmenityDto);
  }

  @Get()
  @ApiOperation({ summary: 'List active amenities' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated active amenities, returned in data.items with data.meta',
    type: AmenityEntity,
  })
  findAll(@Query() query: QueryAmenityDto) {
    return this.amenitiesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an active amenity by id' })
  @ApiParam({
    name: 'id',
    description: 'Amenity UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Amenity',
    type: AmenityEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Amenity not found',
  })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.amenitiesService.findOne(id);
  }

  @Patch(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({ summary: 'Update an amenity (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Amenity UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateAmenityDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Amenity updated',
    type: AmenityEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Amenity or category not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'An active amenity already uses this slug',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateAmenityDto: UpdateAmenityDto,
  ) {
    return this.amenitiesService.update(id, updateAmenityDto);
  }

  @Delete(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({ summary: 'Soft delete an amenity (ADMIN only)' })
  @ApiParam({
    name: 'id',
    description: 'Amenity UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Amenity deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Amenity not found',
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.amenitiesService.remove(id);
  }
}
