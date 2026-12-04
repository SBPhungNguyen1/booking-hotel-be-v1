import { ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { IsOptional } from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { MAX_ROOM_INVENTORY_RANGE_DAYS } from '../room-inventory.constants.js';

export class QueryRoomInventoriesDto {
  @IsOptional()
  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.startDate'),
  })
  @ApiPropertyOptional({
    example: '2026-12-10',
    description:
      'Inclusive lower date bound (YYYY-MM-DD). When both bounds are set the range cannot exceed ' +
      `${MAX_ROOM_INVENTORY_RANGE_DAYS} days.`,
  })
  start_date?: string;

  @IsOptional()
  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.endDate'),
  })
  @ApiPropertyOptional({
    example: '2026-12-20',
    description: 'Inclusive upper date bound (YYYY-MM-DD).',
  })
  end_date?: string;
}
