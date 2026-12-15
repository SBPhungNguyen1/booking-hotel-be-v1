import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PartnerEntity } from './entities/partner.entity.js';
import { PartnersController } from './partners.controller.js';
import { PartnersService } from './partners.service.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([PartnerEntity, UserEntity, RoleEntity])],
  controllers: [PartnersController],
  providers: [PartnersService],
})
export class PartnersModule {}
