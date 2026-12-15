import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { QueryPartnerDto } from './dto/query-partner.dto.js';
import type { UpdatePartnerDto } from './dto/update-partner.dto.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { PartnerEntity } from './entities/partner.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { PartnersService } from './partners.service.js';

const makePartner = (overrides: Partial<PartnerEntity> = {}): PartnerEntity =>
  ({
    id: 'partner-1',
    user_id: 'user-1',
    business_name: 'Sunrise Hotel',
    business_phone: '0901234567',
    business_email: 'contact@sunrisehotel.com',
    tax_code: '0312345678',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    user: undefined,
    ...overrides,
  }) as PartnerEntity;

const makeUser = (overrides: Partial<UserEntity> = {}): UserEntity =>
  ({
    id: 'user-1',
    email: 'customer@example.com',
    password_hash: 'hashed',
    full_name: 'Test User',
    phone: null,
    avatar_url: null,
    is_email_verified: true,
    is_active: true,
    roles: [],
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as UserEntity;

const makeRole = (overrides: Partial<RoleEntity> = {}): RoleEntity =>
  ({
    id: 'role-partner-1',
    name: RoleEnum.PARTNER,
    description: 'Hotel partner',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as RoleEntity;

const partnerUser = { sub: 'user-1', roles: [RoleEnum.PARTNER] };
const otherPartnerUser = { sub: 'user-2', roles: [RoleEnum.PARTNER] };
const adminUser = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };
const customerUser = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
const customerWithPartnerRoleUser = { sub: 'user-3', roles: [RoleEnum.CUSTOMER, RoleEnum.PARTNER] };
const userWithOtherRoles = { sub: 'user-4', roles: [RoleEnum.CUSTOMER, 'OTHER_ROLE'] };

describe('PartnersService', () => {
  let service: PartnersService;
  let partner: PartnerEntity;

  const queryBuilder = {
    leftJoinAndSelect: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const partnerRepo = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    exists: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => queryBuilder),
  };

  const userRepo = {
    findOne: vi.fn(),
    manager: {
      transaction: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    },
  };

  const roleRepo = {
    findOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    partner = makePartner();

    for (const method of Object.values(queryBuilder)) {
      method.mockReturnValue(queryBuilder);
    }
    queryBuilder.getMany.mockResolvedValue([partner]);
    queryBuilder.getManyAndCount.mockResolvedValue([[partner], 1]);

    partnerRepo.create.mockImplementation((data: Partial<PartnerEntity>) =>
      makePartner(data),
    );
    partnerRepo.save.mockImplementation(async (item: PartnerEntity) => item);
    partnerRepo.findOne.mockResolvedValue(partner);
    partnerRepo.exists.mockResolvedValue(false);
    partnerRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    // Mock transaction to call the callback with a mock manager
    userRepo.manager.transaction.mockImplementation(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
      const mockManager = {
        findOne: vi.fn(),
        save: vi.fn().mockImplementation(async (item: any) => item),
        create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
      };
      return cb(mockManager as any);
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PartnersService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(PartnerEntity),
          useValue: partnerRepo,
        },
        {
          provide: getRepositoryToken(UserEntity),
          useValue: userRepo,
        },
        {
          provide: getRepositoryToken(RoleEntity),
          useValue: roleRepo,
        },
      ],
    }).compile();

    service = module.get<PartnersService>(PartnersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const dto = {
      business_name: 'Sunrise Hotel',
      business_phone: '0901234567',
      business_email: 'contact@sunrisehotel.com',
      tax_code: '0312345678',
    };

    beforeEach(() => {
      roleRepo.findOne.mockResolvedValue(makeRole());
    });

    it('creates a profile for a CUSTOMER-only user and assigns PARTNER role', async () => {
      const customerWithRoles = makeUser({
        id: 'customer-1',
        roles: [makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER })],
      });
      const createdPartner = makePartner({ id: 'partner-1', user_id: 'customer-1' });

      userRepo.findOne.mockResolvedValue(customerWithRoles);
      userRepo.manager.transaction.mockImplementationOnce(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
        const mockManager = {
          findOne: vi.fn()
            .mockResolvedValueOnce(customerWithRoles) // for lockedUser (no relations)
            .mockResolvedValueOnce(customerWithRoles) // for userWithRoles (with relations)
            .mockResolvedValueOnce(createdPartner), // for partnerWithUser
          save: vi.fn().mockImplementation(async (item: any) => item),
          create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
        };
        return cb(mockManager as any);
      });

      const result = await service.create(dto, customerUser);

      expect(roleRepo.findOne).toHaveBeenCalledWith({ where: { name: RoleEnum.PARTNER } });
      expect(userRepo.manager.transaction).toHaveBeenCalled();
      expect(result.user_id).toBe('customer-1');
    });

    it('creates a profile for a user who already has PARTNER role (no duplicate role assignment)', async () => {
      const userWithBothRoles = makeUser({
        id: 'user-3',
        roles: [
          makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER }),
          makeRole({ id: 'role-partner-1', name: RoleEnum.PARTNER }),
        ],
      });
      const createdPartner = makePartner({ id: 'partner-1', user_id: 'user-3' });

      userRepo.findOne.mockResolvedValue(userWithBothRoles);
      userRepo.manager.transaction.mockImplementationOnce(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
        const mockManager = {
          findOne: vi.fn().mockResolvedValue(createdPartner), // only for partnerWithUser (role assignment skipped)
          save: vi.fn().mockImplementation(async (item: any) => item),
          create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
        };
        return cb(mockManager as any);
      });

      const result = await service.create(dto, customerWithPartnerRoleUser);

      expect(roleRepo.findOne).toHaveBeenCalledWith({ where: { name: RoleEnum.PARTNER } });
      expect(userRepo.manager.transaction).toHaveBeenCalled();
      expect(result.user_id).toBe('user-3');
    });

    it('preserves existing CUSTOMER role when assigning PARTNER role', async () => {
      const customerWithRoles = makeUser({
        id: 'customer-1',
        roles: [makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER })],
      });
      const createdPartner = makePartner({ id: 'partner-1', user_id: 'customer-1' });

      let savedUser: UserEntity | null = null;
      userRepo.findOne.mockResolvedValue(customerWithRoles);
      userRepo.manager.transaction.mockImplementationOnce(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
        const mockManager = {
          findOne: vi.fn()
            .mockResolvedValueOnce(customerWithRoles) // for lockedUser (no relations)
            .mockResolvedValueOnce(customerWithRoles) // for userWithRoles (with relations)
            .mockResolvedValueOnce(createdPartner), // for partnerWithUser
          save: vi.fn().mockImplementation(async (item: any) => {
            if (item instanceof UserEntity || item.roles !== undefined) {
              savedUser = item;
            }
            return item;
          }),
          create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
        };
        return cb(mockManager as any);
      });

      await service.create(dto, customerUser);

      expect(savedUser).toBeDefined();
      expect(savedUser!.roles).toHaveLength(2);
      expect(savedUser!.roles.map(r => r.name)).toEqual(expect.arrayContaining([RoleEnum.CUSTOMER, RoleEnum.PARTNER]));
    });

    it('preserves existing additional roles when assigning PARTNER role', async () => {
      const otherRole = makeRole({ id: 'role-other-1', name: 'OTHER_ROLE' });
      const userWithOtherRolesEntity = makeUser({
        id: 'user-4',
        roles: [
          makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER }),
          otherRole,
        ],
      });
      const createdPartner = makePartner({ id: 'partner-1', user_id: 'user-4' });

      let savedUser: UserEntity | null = null;
      userRepo.findOne.mockResolvedValue(userWithOtherRolesEntity);
      userRepo.manager.transaction.mockImplementationOnce(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
        const mockManager = {
          findOne: vi.fn()
            .mockResolvedValueOnce(userWithOtherRolesEntity) // for lockedUser (no relations)
            .mockResolvedValueOnce(userWithOtherRolesEntity) // for userWithRoles (with relations)
            .mockResolvedValueOnce(createdPartner), // for partnerWithUser
          save: vi.fn().mockImplementation(async (item: any) => {
            if (item instanceof UserEntity || item.roles !== undefined) {
              savedUser = item;
            }
            return item;
          }),
          create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
        };
        return cb(mockManager as any);
      });

      await service.create(dto, userWithOtherRoles);

      expect(savedUser).toBeDefined();
      expect(savedUser!.roles).toHaveLength(3);
      expect(savedUser!.roles.map(r => r.name)).toEqual(expect.arrayContaining([RoleEnum.CUSTOMER, 'OTHER_ROLE', RoleEnum.PARTNER]));
    });

    it('rejects a second profile for the same user', async () => {
      partnerRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.create({ business_name: 'Second Hotel' }, customerUser),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(partnerRepo.create).not.toHaveBeenCalled();
      expect(userRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects users without CUSTOMER or PARTNER role', async () => {
      const unauthorizedUser = { sub: 'user-5', roles: ['SOME_OTHER_ROLE'] };

      await expect(
        service.create({ business_name: 'Sunrise Hotel' }, unauthorizedUser),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.exists).not.toHaveBeenCalled();
      expect(userRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when PARTNER role is not found in database', async () => {
      roleRepo.findOne.mockResolvedValue(null);
      userRepo.findOne.mockResolvedValue(makeUser({
        id: 'customer-1',
        roles: [makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER })],
      }));

      await expect(
        service.create(dto, customerUser),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(userRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when user is not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(
        service.create(dto, customerUser),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(userRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rolls back role assignment if partner profile creation fails', async () => {
      const customerWithRoles = makeUser({
        id: 'customer-1',
        roles: [makeRole({ id: 'role-customer-1', name: RoleEnum.CUSTOMER })],
      });

      userRepo.findOne.mockResolvedValue(customerWithRoles);
      userRepo.manager.transaction.mockImplementationOnce(async (cb: (manager: EntityManager) => Promise<PartnerEntity>) => {
        const mockManager = {
          findOne: vi.fn()
            .mockResolvedValueOnce(customerWithRoles) // for lockedUser
            .mockResolvedValueOnce(customerWithRoles), // for userWithRoles
          save: vi.fn().mockRejectedValue(new Error('DB error')),
          create: vi.fn((Entity: any, data: any) => ({ ...data, id: 'partner-1' })),
        };
        return cb(mockManager as any);
      });

      await expect(
        service.create(dto, customerUser),
      ).rejects.toThrow('DB error');

      expect(userRepo.manager.transaction).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('lists paginated profiles for an administrator', async () => {
      const query = {
        page: 1,
        limit: 10,
        business_name: 'sun',
      } as QueryPartnerDto;

      const result = await service.findAll(query, adminUser);

      expect(queryBuilder.leftJoinAndSelect).toHaveBeenCalledWith(
        'partner.user',
        'user',
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'partner.business_name ILIKE :business_name',
        { business_name: '%sun%' },
      );
      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'partner.created_at',
        'DESC',
      );
      expect(result).toEqual({
        items: [partner],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          total_pages: 1,
        },
      });
    });

    it('returns every record when limit is -1', async () => {
      const result = await service.findAll(
        { page: 1, limit: -1 } as QueryPartnerDto,
        adminUser,
      );

      expect(queryBuilder.skip).not.toHaveBeenCalled();
      expect(result.meta).toEqual({
        page: 1,
        limit: -1,
        total: 1,
        total_pages: 1,
      });
    });

    it('rejects listing for a partner', async () => {
      await expect(
        service.findAll({ page: 1, limit: 10 } as QueryPartnerDto, partnerUser),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('rejects listing for a customer', async () => {
      await expect(
        service.findAll(
          { page: 1, limit: 10 } as QueryPartnerDto,
          customerUser,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('returns the authenticated partner own profile', async () => {
      const result = await service.findOne('partner-1', partnerUser);

      expect(result).toBe(partner);
      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'partner-1' },
        relations: { user: true },
      });
    });

    it('lets an administrator read any profile', async () => {
      const result = await service.findOne('partner-1', adminUser);

      expect(result).toBe(partner);
    });

    it('rejects reading another partner profile', async () => {
      await expect(
        service.findOne('partner-1', otherPartnerUser),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a customer even for an existing profile', async () => {
      await expect(
        service.findOne('partner-1', customerUser),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws NotFoundException for a nonexistent profile', async () => {
      partnerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findOne('missing-id', partnerUser),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('updates the authenticated partner own profile', async () => {
      const dto = { business_name: 'Sunrise Hotel & Spa' } as UpdatePartnerDto;

      const result = await service.update('partner-1', dto, partnerUser);

      expect(partnerRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ business_name: 'Sunrise Hotel & Spa' }),
      );
      expect(result.business_name).toBe('Sunrise Hotel & Spa');
    });

    it('rejects updating another partner profile', async () => {
      await expect(
        service.update(
          'partner-1',
          { business_name: 'Hijacked' } as UpdatePartnerDto,
          otherPartnerUser,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a nonexistent profile', async () => {
      partnerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(
          'missing-id',
          { business_name: 'New name' } as UpdatePartnerDto,
          partnerUser,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft deletes the authenticated partner own profile', async () => {
      const result = await service.remove('partner-1', partnerUser);

      expect(partnerRepo.softDelete).toHaveBeenCalledWith('partner-1');
      expect(result).toBeNull();
    });

    it('rejects deleting another partner profile', async () => {
      await expect(
        service.remove('partner-1', otherPartnerUser),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.softDelete).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a nonexistent profile', async () => {
      partnerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('missing-id', partnerUser),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});