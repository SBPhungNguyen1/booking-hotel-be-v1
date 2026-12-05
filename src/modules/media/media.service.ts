import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import ImageKit, { toFile } from '@imagekit/nodejs';
import { randomUUID } from 'node:crypto';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { UploadImageResponseDto } from './dto/upload-image-response.dto.js';
import { MediaPurpose } from './enums/media-purpose.enum.js';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  IMAGEKIT_CLIENT,
  MAX_IMAGE_SIZE_BYTES,
} from './media.constants.js';
import { MEDIA_PURPOSE_FOLDERS } from './enums/media-purpose.enum.js';
import type { UploadedImageFile } from './types/uploaded-image-file.type.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function startsWith(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) {
    return false;
  }

  return bytes.every((byte, index) => buffer[index] === byte);
}

// match format
function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  switch (mimeType) {
    case 'image/jpeg':
      return startsWith(buffer, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(
        buffer,
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      );
    case 'image/webp':
      return (
        startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}

@Injectable()
export class MediaService {
  constructor(
    @Inject(IMAGEKIT_CLIENT)
    private readonly imageKit: ImageKit,

    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  // AVATAR is a personal action. Hotel and room imagery only belongs to a
  // Partner business or an administrator. Resource-level ownership is enforced
  // again when the returned URL is attached through the Hotel Images or Room
  // Images APIs, so holding a URL never implies ownership.
  private assertPurposeAllowed(
    purpose: MediaPurpose,
    requester: Requester,
  ): void {
    if (!Object.values(MediaPurpose).includes(purpose)) {
      throw new BadRequestException(this.i18n.t('errors.media.invalidPurpose'));
    }

    if (purpose === MediaPurpose.AVATAR) {
      return;
    }

    const canManageHotelMedia =
      this.hasRole(requester, RoleEnum.PARTNER) ||
      this.hasRole(requester, RoleEnum.ADMIN);

    if (!canManageHotelMedia) {
      throw new ForbiddenException(
        this.i18n.t('errors.media.purposeForbidden'),
      );
    }
  }

  private validateFile(file: UploadedImageFile | undefined): void {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException(this.i18n.t('errors.media.fileRequired'));
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new PayloadTooLargeException(
        this.i18n.t('errors.media.fileTooLarge'),
      );
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype as never)) {
      throw new BadRequestException(
        this.i18n.t('errors.media.unsupportedFormat'),
      );
    }

    if (!hasValidImageSignature(file.buffer, file.mimetype)) {
      throw new BadRequestException(this.i18n.t('errors.media.invalidContent'));
    }
  }

  // ImageKit file names only allow a-z, A-Z, 0-9, dots and hyphens. The
  // extension follows the validated MIME type rather than the client name.
  private buildFileName(originalName: string, mimeType: string): string {
    const baseName = originalName
      // Keep only the last path segment so a crafted client name can never
      // influence where the file lands in the media library.
      .split(/[\\/]/)
      .pop()!
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 80);

    const extension = EXTENSION_BY_MIME_TYPE[mimeType] ?? 'jpg';

    return `${baseName || 'image'}-${randomUUID()}.${extension}`;
  }

  private errorCode(error: unknown): string | undefined {
    if (error && typeof error === 'object' && 'code' in error) {
      const code = (error as { code?: unknown }).code;
      return typeof code === 'string' ? code : undefined;
    }

    return undefined;
  }

  async uploadImage(
    file: UploadedImageFile | undefined,
    purpose: MediaPurpose,
    requester: Requester,
  ): Promise<UploadImageResponseDto> {
    this.assertPurposeAllowed(purpose, requester);
    this.validateFile(file);

    // validateFile guarantees the file is present.
    const uploaded = file as UploadedImageFile;
    const fileName = this.buildFileName(
      uploaded.originalname,
      uploaded.mimetype,
    );
    const folder = MEDIA_PURPOSE_FOLDERS[purpose];

    try {
      const result = await this.imageKit.files.upload({
        file: await toFile(uploaded.buffer, fileName, {
          type: uploaded.mimetype,
        }),
        fileName,
        folder,
      });

      return UploadImageResponseDto.fromImageKit(result);
    } catch (error) {
      // Provider error details can contain request internals, so only the
      // error code is logged and the client always sees the translated
      // message.
      console.error('ImageKit upload failed', {
        code: this.errorCode(error),
      });

      throw new BadGatewayException(this.i18n.t('errors.media.uploadFailed'));
    }
  }
}
