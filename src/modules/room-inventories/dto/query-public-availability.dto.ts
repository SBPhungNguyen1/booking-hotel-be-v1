import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { MAX_ROOM_INVENTORY_RANGE_DAYS } from '../room-inventory.constants.js';

export class QueryPublicAvailabilityDto {
  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.startDate'),
  })
  @ApiProperty({
    example: '2026-12-10',
    description: 'First requested night (YYYY-MM-DD).',
  })
  start_date!: string;

  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.endDate'),
  })
  @ApiProperty({
    example: '2026-12-20',
    description:
      `Last requested night (YYYY-MM-DD), inclusive. The range cannot exceed ` +
      `${MAX_ROOM_INVENTORY_RANGE_DAYS} days.`,
  })
  end_date!: string;
}
