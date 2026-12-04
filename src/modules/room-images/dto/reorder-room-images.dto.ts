import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReorderRoomImageItemDto {
  @IsUUID(undefined, { message: i18nValidationMessage('validation.isUUID') })
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.roomImage.displayOrder'),
  })
  @ApiProperty({ example: 0, minimum: 0 })
  display_order!: number;
}

export class ReorderRoomImagesDto {
  @IsArray({ message: i18nValidationMessage('validation.isArray') })
  @ArrayMinSize(1, {
    message: i18nValidationMessage('validation.arrayMinSize'),
  })
  @ValidateNested({ each: true })
  @Type(() => ReorderRoomImageItemDto)
  @ApiProperty({ type: [ReorderRoomImageItemDto] })
  items!: ReorderRoomImageItemDto[];
}
