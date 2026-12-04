import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { AvailabilityCheckResponseDto } from './dto/availability-check-response.dto.js';
import { CheckAvailabilityDto } from './dto/check-availability.dto.js';
import { RoomInventoriesService } from './room-inventories.service.js';

@ApiTags('Availability')
@Public()
@Controller('availability')
export class AvailabilityController {
  constructor(
    private readonly roomInventoriesService: RoomInventoriesService,
  ) {}

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check availability for several room types across a whole stay',
    description:
      'Check-out date is exclusive. Every occupied night must have open inventory for the requested quantity. ' +
      'The result is informational; booking creation revalidates inventory inside its transaction.',
  })
  @ApiBody({ type: CheckAvailabilityDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Per-room-type and per-night availability breakdown',
    type: AvailabilityCheckResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid dates, room types outside the hotel, quantity or occupancy mismatch, or duplicate room types',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Hotel not found or not approved',
  })
  check(@Body() dto: CheckAvailabilityDto) {
    return this.roomInventoriesService.checkAvailability(dto);
  }
}
