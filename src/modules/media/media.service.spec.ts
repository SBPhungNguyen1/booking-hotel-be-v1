import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import type ImageKit from '@imagekit/nodejs';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import { MediaPurpose } from './enums/media-purpose.enum.js';
import { IMAGEKIT_CLIENT, MAX_IMAGE_SIZE_BYTES } from './media.constants.js';
import { MediaService } from './media.service.js';
import type { UploadedImageFile } from './types/uploaded-image-file.type.js';

const pngBuffer = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

const webpBuffer = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

const makeFile = (
  overrides: Partial<UploadedImageFile> = {},
): UploadedImageFile => ({
  fieldname: 'file',
  originalname: 'photo.png',
  mimetype: 'image/png',
  size: pngBuffer.length,
  buffer: pngBuffer,
  ...overrides,
});

const uploadResult = {
  url: 'https://ik.imagekit.io/your_imagekit_id/booking-hotel/avatars/photo.png',
  fileId: 'file-id-1',
  filePath: '/booking-hotel/avatars/photo.png',
  name: 'photo.png',
  size: 123456,
  width: 1200,
  height: 800,
  fileType: 'image',
};

describe('MediaService', () => {
  let service: MediaService;

  const customer = { sub: 'user-1', roles: [RoleEnum.CUSTOMER] };
  const partner = { sub: 'partner-user-1', roles: [RoleEnum.PARTNER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const imageKit = {
    files: {
      upload: vi.fn(),
    },
  };

  let errorLog: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.resetAllMocks();
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    imageKit.files.upload.mockResolvedValue(uploadResult);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: IMAGEKIT_CLIENT,
          useValue: imageKit as unknown as ImageKit,
        },
      ],
    }).compile();

    service = module.get<MediaService>(MediaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('successful upload', () => {
    it('uploads an avatar and returns the ImageKit CDN metadata', async () => {
      const result = await service.uploadImage(
        makeFile(),
        MediaPurpose.AVATAR,
        customer,
      );

      expect(imageKit.files.upload).toHaveBeenCalledTimes(1);
      expect(result).toEqual(uploadResult);
    });

    it('maps every purpose to its backend-controlled folder', async () => {
      await service.uploadImage(makeFile(), MediaPurpose.AVATAR, customer);
      await service.uploadImage(
        makeFile(),
        MediaPurpose.HOTEL_IMAGE,
        partner,
      );
      await service.uploadImage(makeFile(), MediaPurpose.ROOM_IMAGE, admin);

      expect(imageKit.files.upload).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ folder: 'booking-hotel/avatars' }),
      );
      expect(imageKit.files.upload).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ folder: 'booking-hotel/hotels' }),
      );
      expect(imageKit.files.upload).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({ folder: 'booking-hotel/rooms' }),
      );
    });

    it('derives the file name and extension from the validated image, not the client path', async () => {
      await service.uploadImage(
        makeFile({ originalname: '../../etc/passwd.jpeg' }),
        MediaPurpose.AVATAR,
        customer,
      );

      const uploadCall = imageKit.files.upload.mock.calls[0]?.[0] as {
        fileName: string;
      };

      expect(uploadCall.fileName).toMatch(/^passwd-[0-9a-f-]{36}\.png$/);
      expect(uploadCall.fileName).not.toContain('/');
      expect(uploadCall.fileName).not.toContain('..');
    });

    it('returns null for metadata ImageKit did not provide', async () => {
      imageKit.files.upload.mockResolvedValueOnce({
        url: uploadResult.url,
      });

      const result = await service.uploadImage(
        makeFile(),
        MediaPurpose.AVATAR,
        customer,
      );

      expect(result.fileId).toBeNull();
      expect(result.width).toBeNull();
      expect(result).not.toHaveProperty('privateKey');
    });

    it('accepts JPEG and WebP content', async () => {
      await expect(
        service.uploadImage(
          makeFile({
            originalname: 'photo.jpg',
            mimetype: 'image/jpeg',
            buffer: jpegBuffer,
            size: jpegBuffer.length,
          }),
          MediaPurpose.HOTEL_IMAGE,
          partner,
        ),
      ).resolves.toEqual(uploadResult);

      await expect(
        service.uploadImage(
          makeFile({
            originalname: 'photo.webp',
            mimetype: 'image/webp',
            buffer: webpBuffer,
            size: webpBuffer.length,
          }),
          MediaPurpose.ROOM_IMAGE,
          partner,
        ),
      ).resolves.toEqual(uploadResult);
    });
  });

  describe('file validation', () => {
    it('rejects a missing file', async () => {
      await expect(
        service.uploadImage(undefined, MediaPurpose.AVATAR, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });

    it('rejects an empty file', async () => {
      await expect(
        service.uploadImage(
          makeFile({ buffer: Buffer.alloc(0), size: 0 }),
          MediaPurpose.AVATAR,
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });

    it('rejects an unsupported MIME type', async () => {
      for (const mimetype of [
        'image/gif',
        'image/svg+xml',
        'application/pdf',
        'text/html',
        'application/octet-stream',
      ]) {
        await expect(
          service.uploadImage(
            makeFile({ mimetype }),
            MediaPurpose.AVATAR,
            customer,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });

    it('rejects content that does not match the declared image type', async () => {
      await expect(
        service.uploadImage(
          makeFile({
            mimetype: 'image/png',
            buffer: Buffer.from('<html>not an image</html>'),
          }),
          MediaPurpose.AVATAR,
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });

    it('rejects a file that exceeds the 10 MB limit', async () => {
      await expect(
        service.uploadImage(
          makeFile({ size: MAX_IMAGE_SIZE_BYTES + 1 }),
          MediaPurpose.AVATAR,
          customer,
        ),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });
  });

  describe('purpose authorization', () => {
    it('lets any authenticated user upload an avatar', async () => {
      await expect(
        service.uploadImage(makeFile(), MediaPurpose.AVATAR, customer),
      ).resolves.toBeDefined();
    });

    it('rejects hotel and room uploads from a customer', async () => {
      await expect(
        service.uploadImage(makeFile(), MediaPurpose.HOTEL_IMAGE, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        service.uploadImage(makeFile(), MediaPurpose.ROOM_IMAGE, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });

    it('allows partner and admin hotel and room uploads', async () => {
      await expect(
        service.uploadImage(makeFile(), MediaPurpose.HOTEL_IMAGE, partner),
      ).resolves.toBeDefined();
      await expect(
        service.uploadImage(makeFile(), MediaPurpose.ROOM_IMAGE, partner),
      ).resolves.toBeDefined();
      await expect(
        service.uploadImage(makeFile(), MediaPurpose.ROOM_IMAGE, admin),
      ).resolves.toBeDefined();
    });

    it('rejects an unknown purpose even when the service is called directly', async () => {
      await expect(
        service.uploadImage(
          makeFile(),
          'UNKNOWN' as MediaPurpose,
          partner,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageKit.files.upload).not.toHaveBeenCalled();
    });
  });

  describe('provider failures', () => {
    it('translates a provider rejection into a bad gateway without leaking details', async () => {
      imageKit.files.upload.mockRejectedValueOnce(
        Object.assign(new Error('invalid private_key private_test_123'), {
          code: 'authentication_error',
        }),
      );

      const promise = service.uploadImage(
        makeFile(),
        MediaPurpose.AVATAR,
        customer,
      );

      await expect(promise).rejects.toBeInstanceOf(BadGatewayException);

      await promise.catch((error: Error) => {
        expect(error.message).toBe('errors.media.uploadFailed');
        expect(error.message).not.toContain('private_test_123');
      });
    });

    it('treats a response without a CDN URL as a provider failure', async () => {
      imageKit.files.upload.mockResolvedValueOnce({ fileId: 'file-id-1' });

      await expect(
        service.uploadImage(makeFile(), MediaPurpose.AVATAR, customer),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('does not log credentials', async () => {
      imageKit.files.upload.mockRejectedValueOnce(
        Object.assign(new Error('invalid private_key'), {
          code: 'authentication_error',
        }),
      );

      await expect(
        service.uploadImage(makeFile(), MediaPurpose.AVATAR, customer),
      ).rejects.toBeInstanceOf(BadGatewayException);

      const logged = JSON.stringify(errorLog.mock.calls);
      expect(logged).not.toContain('private_key');
    });
  });
});
