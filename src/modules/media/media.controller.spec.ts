import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { MediaPurpose } from './enums/media-purpose.enum.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';
import type { UploadedImageFile } from './types/uploaded-image-file.type.js';

describe('MediaController', () => {
  let controller: MediaController;

  const request = {
    user: {
      sub: 'user-1',
      email: 'john.doe@gmail.com',
      name: 'John Doe',
      roles: ['CUSTOMER'],
      jti: 'jti-1',
    },
  } as RequestWithUser;

  const file: UploadedImageFile = {
    fieldname: 'file',
    originalname: 'photo.png',
    mimetype: 'image/png',
    size: 10,
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  };

  const mediaService = {
    uploadImage: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MediaController],
      providers: [{ provide: MediaService, useValue: mediaService }],
    }).compile();

    controller = module.get<MediaController>(MediaController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires authentication', () => {
    const handler = Object.getOwnPropertyDescriptor(
      MediaController.prototype,
      'uploadImage',
    )?.value;

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
  });

  it('delegates the upload with the file, purpose and authenticated user', async () => {
    await controller.uploadImage(file, { purpose: MediaPurpose.AVATAR }, request);

    expect(mediaService.uploadImage).toHaveBeenCalledWith(
      file,
      MediaPurpose.AVATAR,
      request.user,
    );
  });
});
