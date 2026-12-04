import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { QueryPartnerDto } from './dto/query-partner.dto.js';
import type { UpdatePartnerDto } from './dto/update-partner.dto.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { PartnerEntity } from './entities/partner.entity.js';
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
    ...overrides,
  }) as PartnerEntity;

const partnerUser = { sub: 'user-1', roles: [RoleEnum.PARTNER] };
const otherPartnerUser = { sub: 'user-2', roles: [RoleEnum.PARTNER] };
const adminUser = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };
const customerUser = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };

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

  // adminCreate looks up the target user and its roles.
  const userRepo = {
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
      ],
    }).compile();

    service = module.get<PartnersService>(PartnersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates a profile for the authenticated partner', async () => {
      const dto = {
        business_name: 'Sunrise Hotel',
        business_phone: '0901234567',
        business_email: 'contact@sunrisehotel.com',
        tax_code: '0312345678',
      };

      const result = await service.create(dto, partnerUser);

      expect(partnerRepo.create).toHaveBeenCalledWith({
        ...dto,
        user_id: 'user-1',
      });
      expect(partnerRepo.save).toHaveBeenCalled();
      expect(result.user_id).toBe('user-1');
    });

    it('rejects a second profile for the same user', async () => {
      partnerRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.create({ business_name: 'Second Hotel' }, partnerUser),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(partnerRepo.create).not.toHaveBeenCalled();
    });

    it('rejects users without the PARTNER role', async () => {
      await expect(
        service.create({ business_name: 'Sunrise Hotel' }, customerUser),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.exists).not.toHaveBeenCalled();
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
