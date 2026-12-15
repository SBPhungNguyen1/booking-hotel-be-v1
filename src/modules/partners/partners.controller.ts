import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { CreatePartnerDto } from './dto/create-partner.dto.js';
import { QueryPartnerDto } from './dto/query-partner.dto.js';
import { UpdatePartnerDto } from './dto/update-partner.dto.js';
import { PartnerEntity } from './entities/partner.entity.js';
import { PartnersService } from './partners.service.js';
import { AdminCreatePartnerDto } from './dto/admin-create-partner.dto.js';

@ApiTags('Partners')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN, RoleEnum.PARTNER)
@Controller('partners')
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Post()
  @Roles(RoleEnum.CUSTOMER, RoleEnum.PARTNER)
  @ApiOperation({ summary: 'Create the authenticated user partner profile' })
  @ApiBody({ type: CreatePartnerDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Partner profile created',
    type: PartnerEntity,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The user is not authorized to create a partner profile',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'The user already has a partner profile',
  })
  create(
    @Body() createPartnerDto: CreatePartnerDto,
    @Req() request: RequestWithUser,
  ) {
    return this.partnersService.create(createPartnerDto, request.user);
  }

  @Post('admin')
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({
    summary: 'Create a partner profile for an existing user (ADMIN only)',
  })
  @ApiBody({ type: AdminCreatePartnerDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Partner profile created successfully',
    type: PartnerEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The selected user does not have the PARTNER role',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'The user already has a partner profile',
  })
  adminCreate(
    @Body() dto: AdminCreatePartnerDto,
    @Req() request: RequestWithUser,
  ) {
    return this.partnersService.adminCreate(dto, request.user);
  }

  @Get()
  @Roles(RoleEnum.ADMIN)
  @ApiOperation({ summary: 'List partner profiles (ADMIN only)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated partner profiles, returned in data.items with data.meta',
    type: PartnerEntity,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Only administrators can list partner profiles',
  })
  findAll(@Query() query: QueryPartnerDto, @Req() request: RequestWithUser) {
    return this.partnersService.findAll(query, request.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a partner profile by id' })
  @ApiParam({
    name: 'id',
    description: 'Partner profile UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Partner profile',
    type: PartnerEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Partner profile not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The partner profile belongs to another user',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.partnersService.findOne(id, request.user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a partner profile' })
  @ApiParam({
    name: 'id',
    description: 'Partner profile UUID',
    format: 'uuid',
  })
  @ApiBody({ type: UpdatePartnerDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Partner profile updated',
    type: PartnerEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Partner profile not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The partner profile belongs to another user',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updatePartnerDto: UpdatePartnerDto,
    @Req() request: RequestWithUser,
  ) {
    return this.partnersService.update(id, updatePartnerDto, request.user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a partner profile' })
  @ApiParam({
    name: 'id',
    description: 'Partner profile UUID',
    format: 'uuid',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Partner profile deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Partner profile not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The partner profile belongs to another user',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.partnersService.remove(id, request.user);
  }
}
