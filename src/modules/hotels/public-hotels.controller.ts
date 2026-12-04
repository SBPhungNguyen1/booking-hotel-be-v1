import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { QueryHotelDetailDto } from './dto/query-hotel-detail.dto.js';
import { QueryHotelDto } from './dto/query-hotel.dto.js';
import { SearchHotelsDto } from './dto/search-hotels.dto.js';
import { HotelEntity } from './entities/hotel.entity.js';
import { HotelsService } from './hotels.service.js';

@ApiTags('Public Hotels')
@Public()
@Controller('hotels')
export class PublicHotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  @Get()
  @ApiOperation({ summary: 'List and search approved hotels' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated approved hotels, returned in data.items with data.meta',
    type: HotelEntity,
  })
  findAll(@Query() query: QueryHotelDto) {
    return this.hotelsService.findPublicAll(query);
  }

  // Declared before :slug so "search" is not treated as a hotel slug.
  @Get('search')
  @ApiOperation({
    summary: 'Search approved hotels by stay requirements',
    description:
      'Accepts the normal hotel filters plus check_in_date, check_out_date, adults, children, rooms, min_price and max_price. ' +
      'Check-out date is exclusive. When dates are supplied only hotels with enough open inventory for every night are returned.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated approved hotels, returned in data.items with data.meta',
  })
  search(@Query() query: SearchHotelsDto) {
    return this.hotelsService.searchAvailable(query);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get an approved hotel by slug' })
  @ApiParam({ name: 'slug', description: 'Hotel slug' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Approved hotel with active amenities',
    type: HotelEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  findOne(@Param('slug') slug: string, @Query() query: QueryHotelDetailDto) {
    return this.hotelsService.findPublicOne(slug, query.include === 'images');
  }

  @Get(':slug/amenities')
  @ApiOperation({ summary: 'List active amenities of an approved hotel' })
  @ApiParam({ name: 'slug', description: 'Hotel slug' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Active amenities of the hotel',
    type: [AmenityEntity],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  findAmenities(@Param('slug') slug: string) {
    return this.hotelsService.findPublicAmenities(slug);
  }
}
