import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { CreatePartnerDto } from './dto/create-partner.dto.js';
import { QueryPartnerDto } from './dto/query-partner.dto.js';
import { UpdatePartnerDto } from './dto/update-partner.dto.js';
import { PartnerEntity } from './entities/partner.entity.js';
import { AdminCreatePartnerDto } from './dto/admin-create-partner.dto.js';
import { UserEntity } from '../users/entities/user.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

@Injectable()
export class PartnersService {
  constructor(
    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private assertCanAccess(partner: PartnerEntity, requester: Requester): void {
    if (this.hasRole(requester, RoleEnum.ADMIN)) {
      return;
    }

    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(this.i18n.t('errors.partner.accessDenied'));
    }

    if (partner.user_id !== requester.sub) {
      throw new ForbiddenException(
        this.i18n.t('errors.partner.ownProfileOnly'),
      );
    }
  }

  private async findPartnerById(id: string): Promise<PartnerEntity> {
    const partner = await this.partnerRepo.findOne({
      where: { id },
      relations: {
        user: true,
      },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner;
  }

  async create(
    createPartnerDto: CreatePartnerDto,
    requester: Requester,
  ): Promise<PartnerEntity> {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.partner.createRequiresPartnerRole'),
      );
    }

    const isProfileExisted = await this.partnerRepo.exists({
      where: { user_id: requester.sub },
    });

    if (isProfileExisted) {
      throw new ConflictException(this.i18n.t('errors.partner.alreadyExists'));
    }

    // user_id always comes from the authenticated JWT, never from the body.
    const partner = this.partnerRepo.create({
      business_name: createPartnerDto.business_name,
      business_phone: createPartnerDto.business_phone ?? null,
      business_email: createPartnerDto.business_email ?? null,
      tax_code: createPartnerDto.tax_code ?? null,
      user_id: requester.sub,
    });

    const saved = await this.partnerRepo.save(partner);

    return this.findOne(saved.id, requester);
  }

  async adminCreate(
    dto: AdminCreatePartnerDto,
    requester: Requester,
  ): Promise<PartnerEntity> {
    // 1. Only ADMIN can create a profile for another user.
    if (!this.hasRole(requester, RoleEnum.ADMIN)) {
      throw new ForbiddenException(
        this.i18n.t('errors.partner.adminCreateForbidden'),
      );
    }

    // 2. Check whether the target user exists.
    const user = await this.userRepo.findOne({
      where: { id: dto.user_id },
      relations: {
        roles: true,
      },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.user.notFound'));
    }

    // 3. The target user must already have PARTNER role.
    const isPartner = user.roles?.some(
      (role) => role.name === RoleEnum.PARTNER,
    );

    if (!isPartner) {
      throw new BadRequestException(
        this.i18n.t('errors.partner.targetMissingPartnerRole'),
      );
    }

    // 4. Prevent duplicate Partner Profiles.
    const isProfileExisted = await this.partnerRepo.exists({
      where: { user_id: user.id },
    });

    if (isProfileExisted) {
      throw new ConflictException(this.i18n.t('errors.partner.alreadyExists'));
    }

    // 5. Create the Partner Profile.
    const partner = this.partnerRepo.create({
      user_id: user.id,
      business_name: dto.business_name,
      business_phone: dto.business_phone ?? null,
      business_email: dto.business_email ?? null,
      tax_code: dto.tax_code ?? null,
    });

    const saved = await this.partnerRepo.save(partner);

    return this.findOne(saved.id, requester);
  }

  async findAll(
    query: QueryPartnerDto,
    requester: Requester,
  ): Promise<PaginationResult<PartnerEntity>> {
    if (!this.hasRole(requester, RoleEnum.ADMIN)) {
      throw new ForbiddenException(this.i18n.t('errors.partner.listForbidden'));
    }

    const page = Number(query.page);
    const limit = Number(query.limit);

    const qb = this.partnerRepo
      .createQueryBuilder('partner')
      .leftJoinAndSelect('partner.user', 'user');

    if (query.business_name) {
      qb.andWhere('partner.business_name ILIKE :business_name', {
        business_name: `%${query.business_name}%`,
      });
    }

    if (query.business_email) {
      qb.andWhere('partner.business_email ILIKE :business_email', {
        business_email: `%${query.business_email}%`,
      });
    }

    if (query.business_phone) {
      qb.andWhere('partner.business_phone ILIKE :business_phone', {
        business_phone: `%${query.business_phone}%`,
      });
    }

    if (query.tax_code) {
      qb.andWhere('partner.tax_code ILIKE :tax_code', {
        tax_code: `%${query.tax_code}%`,
      });
    }

    const allowedSortFields = [
      'business_name',
      'business_email',
      'business_phone',
      'tax_code',
      'created_at',
      'updated_at',
    ];

    const sortBy = query.sort_by || 'created_at';
    const sortOrder = query.sort_order || 'DESC';

    if (!allowedSortFields.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder.toUpperCase())) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`partner.${sortBy}`, sortOrder.toUpperCase() as 'ASC' | 'DESC');

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items,
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, requester: Requester): Promise<PartnerEntity> {
    const partner = await this.findPartnerById(id);

    this.assertCanAccess(partner, requester);

    return partner;
  }

  async update(
    id: string,
    updatePartnerDto: UpdatePartnerDto,
    requester: Requester,
  ): Promise<PartnerEntity> {
    const partner = await this.findPartnerById(id);

    this.assertCanAccess(partner, requester);

    Object.assign(partner, updatePartnerDto);

    return this.partnerRepo.save(partner);
  }

  async remove(id: string, requester: Requester): Promise<null> {
    const partner = await this.findPartnerById(id);

    this.assertCanAccess(partner, requester);

    await this.partnerRepo.softDelete(partner.id);

    return null;
  }
}
