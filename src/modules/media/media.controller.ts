import {
  Body,
  Controller,
  HttpStatus,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { UploadImageDto } from './dto/upload-image.dto.js';
import { UploadImageResponseDto } from './dto/upload-image-response.dto.js';
import { MediaPurpose } from './enums/media-purpose.enum.js';
import { MAX_IMAGE_SIZE_BYTES } from './media.constants.js';
import { MediaService } from './media.service.js';
import type { UploadedImageFile } from './types/uploaded-image-file.type.js';

@ApiTags('Media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('images')
  @ApiOperation({
    summary: 'Upload one image to ImageKit',
    description:
      'Accepts multipart/form-data with a binary `file` part and a `purpose` part. ' +
      'JPEG, PNG and WebP up to 10 MB are accepted and stored in a ' +
      'backend-controlled ImageKit folder. The returned `url` is the CDN URL to ' +
      'persist through the Profiles, Hotel Images or Room Images API.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'purpose'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG or WebP image, maximum 10 MB',
        },
        purpose: {
          type: 'string',
          enum: Object.values(MediaPurpose),
          description:
            'AVATAR is open to any authenticated user. HOTEL_IMAGE and ' +
            'ROOM_IMAGE require the PARTNER or ADMIN role.',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Image uploaded to ImageKit',
    type: UploadImageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Missing file, unsupported format, content that is not a real image, ' +
      'or an invalid upload purpose',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid bearer token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description:
      'The authenticated user cannot upload images for the requested purpose',
  })
  @ApiResponse({
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    description: 'The image exceeds the 10 MB limit',
  })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'The image provider could not store the file',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
    }),
  )
  uploadImage(
    @UploadedFile() file: UploadedImageFile | undefined,
    @Body() uploadImageDto: UploadImageDto,
    @Req() request: RequestWithUser,
  ) {
    return this.mediaService.uploadImage(
      file,
      uploadImageDto.purpose,
      request.user,
    );
  }
}
