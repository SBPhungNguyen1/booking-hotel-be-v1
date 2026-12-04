import { PartialType } from '@nestjs/swagger';

import { CreateRoomImageDto } from './create-room-image.dto.js';

export class UpdateRoomImageDto extends PartialType(CreateRoomImageDto) {}
