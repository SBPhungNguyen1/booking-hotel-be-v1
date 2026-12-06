import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { CancellationPoliciesService } from './cancellation-policies.service.js';
import { CreateCancellationPolicyDto } from './dto/create-cancellation-policy.dto.js';
import { UpdateCancellationPolicyDto } from './dto/update-cancellation-policy.dto.js';
import { CancellationPolicyEntity } from './entities/cancellation-policy.entity.js';

@ApiTags('Cancellation policies')
@Controller('cancellation-policies')
export class CancellationPoliciesController {
  constructor(
    private readonly cancellationPoliciesService: CancellationPoliciesService,
  ) {}

  @Get('active')
  @Public()
  @ApiOperation({
    summary: 'Get the active global cancellation policy',
    description:
      'Bookings snapshot this policy at creation. Changing it never alters an existing booking.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Active policy with its refund rules',
    type: CancellationPolicyEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No cancellation policy is currently active',
  })
  findActive() {
    return this.cancellationPoliciesService.getActivePolicy();
  }

  @Post()
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a cancellation policy (ADMIN only)' })
  @ApiBody({ type: CreateCancellationPolicyDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Policy created with its rules',
    type: CancellationPolicyEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Rules are empty, duplicated, out of range, or lack a 0-hour catch-all',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Another policy was activated concurrently',
  })
  create(@Body() createCancellationPolicyDto: CreateCancellationPolicyDto) {
    return this.cancellationPoliciesService.create(createCancellationPolicyDto);
  }

  @Get()
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List cancellation policies (ADMIN only)' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Policies with their rules, newest first',
  })
  findAll() {
    return this.cancellationPoliciesService.findAll();
  }

  @Get(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get a cancellation policy (ADMIN only)' })
  @ApiParam({ name: 'id', description: 'Policy UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Policy with its rules',
    type: CancellationPolicyEntity,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Policy not found',
  })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cancellationPoliciesService.findOne(id);
  }

  @Patch(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update a cancellation policy and replace its rules (ADMIN only)',
    description:
      'Existing booking snapshots are never modified. Activating this policy deactivates the previous active policy.',
  })
  @ApiParam({ name: 'id', description: 'Policy UUID', format: 'uuid' })
  @ApiBody({ type: UpdateCancellationPolicyDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Policy updated',
    type: CancellationPolicyEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid rule set',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Policy not found',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateCancellationPolicyDto: UpdateCancellationPolicyDto,
  ) {
    return this.cancellationPoliciesService.update(
      id,
      updateCancellationPolicyDto,
    );
  }

  @Post(':id/activate')
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activate a cancellation policy (ADMIN only)',
    description: 'Atomically deactivates the previously active policy.',
  })
  @ApiParam({ name: 'id', description: 'Policy UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Policy activated',
    type: CancellationPolicyEntity,
  })
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.cancellationPoliciesService.activate(id);
  }

  @Delete(':id')
  @Roles(RoleEnum.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Soft delete a cancellation policy (ADMIN only)',
    description: 'The active policy cannot be deleted; deactivate it first.',
  })
  @ApiParam({ name: 'id', description: 'Policy UUID', format: 'uuid' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Policy deleted' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The active policy cannot be deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Policy not found',
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.cancellationPoliciesService.remove(id);
  }
}
