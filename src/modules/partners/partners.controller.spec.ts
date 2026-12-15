import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreatePartnerDto } from './dto/create-partner.dto.js';
import type { QueryPartnerDto } from './dto/query-partner.dto.js';
import type { UpdatePartnerDto } from './dto/update-partner.dto.js';
import { PartnersController } from './partners.controller.js';
import { PartnersService } from './partners.service.js';

describe('PartnersController', () => {
  let controller: PartnersController;

  const partnersService = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  const request = {
    user: {
      sub: 'user-1',
      email: 'partner@example.com',
      name: 'Demo Partner',
      roles: [RoleEnum.PARTNER],
      jti: 'jti-1',
    },
  } as RequestWithUser;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PartnersController],
      providers: [{ provide: PartnersService, useValue: partnersService }],
    }).compile();

    controller = module.get<PartnersController>(PartnersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates create with the authenticated user', async () => {
    const dto = { business_name: 'Sunrise Hotel' } as CreatePartnerDto;

    await controller.create(dto, request);

    expect(partnersService.create).toHaveBeenCalledWith(dto, request.user);
  });

  it('delegates findAll with the query and authenticated user', async () => {
    const query = { page: 1, limit: 10 } as QueryPartnerDto;

    await controller.findAll(query, request);

    expect(partnersService.findAll).toHaveBeenCalledWith(query, request.user);
  });

  it('delegates findOne with the id and authenticated user', async () => {
    await controller.findOne('partner-1', request);

    expect(partnersService.findOne).toHaveBeenCalledWith(
      'partner-1',
      request.user,
    );
  });

  it('delegates update with the id, dto and authenticated user', async () => {
    const dto = { business_name: 'Updated Hotel' } as UpdatePartnerDto;

    await controller.update('partner-1', dto, request);

    expect(partnersService.update).toHaveBeenCalledWith(
      'partner-1',
      dto,
      request.user,
    );
  });

  it('delegates remove with the id and authenticated user', async () => {
    await controller.remove('partner-1', request);

    expect(partnersService.remove).toHaveBeenCalledWith(
      'partner-1',
      request.user,
    );
  });

  it('routes are restricted to administrators and partners', () => {
    const handlerFor = (name: 'create' | 'findAll') =>
      Object.getOwnPropertyDescriptor(PartnersController.prototype, name)
        ?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, PartnersController)).toEqual([
      RoleEnum.ADMIN,
      RoleEnum.PARTNER,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerFor('create'))).toEqual([
      RoleEnum.CUSTOMER,
      RoleEnum.PARTNER,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerFor('findAll'))).toEqual([
      RoleEnum.ADMIN,
    ]);
  });
});
