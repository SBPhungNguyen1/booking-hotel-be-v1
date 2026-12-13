import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';

export class DashboardQueryDto {
  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({
    example: '2026-12-01',
    format: 'date',
    description:
      'Start date in YYYY-MM-DD format (inclusive). Defaults to the first day of the current month.',
  })
  from?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({
    example: '2026-12-31',
    format: 'date',
    description:
      'End date in YYYY-MM-DD format (inclusive). Defaults to today in Asia/Ho_Chi_Minh.',
  })
  to?: string;
}
