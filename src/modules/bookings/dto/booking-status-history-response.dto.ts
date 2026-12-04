import { ApiProperty } from '@nestjs/swagger';

import { BookingStatus } from '../../../common/enums/booking.enum.js';
import type { BookingStatusHistoryEntity } from '../entities/booking-status-history.entity.js';

export class BookingStatusHistoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: BookingStatus, nullable: true })
  old_status!: BookingStatus | null;

  @ApiProperty({ enum: BookingStatus })
  new_status!: BookingStatus;

  @ApiProperty({ format: 'uuid', nullable: true })
  changed_by!: string | null;

  @ApiProperty({ example: 'Booking created', nullable: true })
  note!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  static fromEntity(
    history: BookingStatusHistoryEntity,
  ): BookingStatusHistoryResponseDto {
    return {
      id: history.id,
      old_status: history.old_status,
      new_status: history.new_status,
      changed_by: history.changed_by,
      note: history.note,
      created_at: history.created_at,
    };
  }
}
