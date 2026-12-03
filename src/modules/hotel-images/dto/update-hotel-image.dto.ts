import { OmitType, PartialType } from '@nestjs/swagger';

import { CreateHotelImageDto } from './create-hotel-image.dto.js';

// Thumbnail changes have their own endpoint so every thumbnail switch is
// performed transactionally. The update payload only changes presentation.
export class UpdateHotelImageDto extends PartialType(
  OmitType(CreateHotelImageDto, ['is_thumbnail'] as const),
) {}
