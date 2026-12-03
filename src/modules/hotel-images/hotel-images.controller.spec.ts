import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreateHotelImageDto } from './dto/create-hotel-image.dto.js';
import type { UpdateHotelImageDto } from './dto/update-hotel-image.dto.js';
import { HotelImagesController } from './hotel-images.controller.js';
import { HotelImagesService } from './hotel-images.service.js';

describe('HotelImagesController', () => {
  let controller: HotelImagesController;

  const request = {
    user: {
      sub: 'user-1',
      roles: [RoleEnum.PARTNER],
    },
  } as RequestWithUser;

  const hotelImagesService = {
    findAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    setThumbnail: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HotelImagesController],
      providers: [
        { provide: HotelImagesService, useValue: hotelImagesService },
      ],
    }).compile();

    controller = module.get<HotelImagesController>(HotelImagesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  const methodValue = (name: keyof HotelImagesController) =>
    Object.getOwnPropertyDescriptor(HotelImagesController.prototype, name)
      ?.value;

  it('marks only the image list as public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, methodValue('findAll'))).toBe(
      true,
    );
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, methodValue('create')),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, methodValue('update')),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, methodValue('setThumbnail')),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, methodValue('remove')),
    ).toBeUndefined();
  });

  it('requires PARTNER or ADMIN for every write operation', () => {
    for (const name of [
      'create',
      'update',
      'setThumbnail',
      'remove',
    ] as const) {
      expect(Reflect.getMetadata(ROLES_KEY, methodValue(name))).toEqual([
        RoleEnum.PARTNER,
        RoleEnum.ADMIN,
      ]);
    }
  });

  it('delegates listing to the service', async () => {
    await controller.findAll('hotel-1');

    expect(hotelImagesService.findAll).toHaveBeenCalledWith('hotel-1');
  });

  it('delegates create with the authenticated user', async () => {
    const dto = {
      image_url: 'https://example.com/image.jpg',
    } as CreateHotelImageDto;

    await controller.create('hotel-1', dto, request);

    expect(hotelImagesService.create).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
  });

  it('delegates update with the authenticated user', async () => {
    const dto = { display_order: 2 } as UpdateHotelImageDto;

    await controller.update('hotel-1', 'image-1', dto, request);

    expect(hotelImagesService.update).toHaveBeenCalledWith(
      'hotel-1',
      'image-1',
      dto,
      request.user,
    );
  });

  it('delegates setting the thumbnail with the authenticated user', async () => {
    await controller.setThumbnail('hotel-1', 'image-1', request);

    expect(hotelImagesService.setThumbnail).toHaveBeenCalledWith(
      'hotel-1',
      'image-1',
      request.user,
    );
  });

  it('delegates removal with the authenticated user', async () => {
    await controller.remove('hotel-1', 'image-1', request);

    expect(hotelImagesService.remove).toHaveBeenCalledWith(
      'hotel-1',
      'image-1',
      request.user,
    );
  });
});
