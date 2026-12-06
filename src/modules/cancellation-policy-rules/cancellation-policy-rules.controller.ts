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
import { CancellationPolicyRulesService } from './cancellation-policy-rules.service.js';
import { CreateCancellationPolicyRuleDto } from './dto/create-cancellation-policy-rule.dto.js';
import { UpdateCancellationPolicyRuleDto } from './dto/update-cancellation-policy-rule.dto.js';
import { CancellationPolicyRuleEntity } from './entities/cancellation-policy-rule.entity.js';

@ApiTags('Cancellation policies')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/cancellation-policies/:policyId/rules')
export class CancellationPolicyRulesController {
  constructor(
    private readonly cancellationPolicyRulesService: CancellationPolicyRulesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the rules of a policy (ADMIN only)' })
  @ApiParam({ name: 'policyId', description: 'Policy UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Rules ordered by display_order',
    type: [CancellationPolicyRuleEntity],
  })
  findAll(@Param('policyId', ParseUUIDPipe) policyId: string) {
    return this.cancellationPolicyRulesService.findAll(policyId);
  }

  @Post()
  @ApiOperation({
    summary: 'Add a rule to a policy (ADMIN only)',
    description: 'The resulting rule set must keep a 0-hour catch-all rule.',
  })
  @ApiParam({ name: 'policyId', description: 'Policy UUID', format: 'uuid' })
  @ApiBody({ type: CreateCancellationPolicyRuleDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Rule created',
    type: CancellationPolicyRuleEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid rule set, duplicate hours or missing catch-all',
  })
  create(
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Body() dto: CreateCancellationPolicyRuleDto,
  ) {
    return this.cancellationPolicyRulesService.create(policyId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one rule of a policy (ADMIN only)' })
  @ApiParam({ name: 'policyId', description: 'Policy UUID', format: 'uuid' })
  @ApiParam({ name: 'id', description: 'Rule UUID', format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Rule',
    type: CancellationPolicyRuleEntity,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Rule not found' })
  findOne(
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cancellationPolicyRulesService.findOne(policyId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update one rule of a policy (ADMIN only)' })
  @ApiParam({ name: 'policyId', description: 'Policy UUID', format: 'uuid' })
  @ApiParam({ name: 'id', description: 'Rule UUID', format: 'uuid' })
  @ApiBody({ type: UpdateCancellationPolicyRuleDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Rule updated',
    type: CancellationPolicyRuleEntity,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid rule set',
  })
  update(
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCancellationPolicyRuleDto,
  ) {
    return this.cancellationPolicyRulesService.update(policyId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove one rule of a policy (ADMIN only)' })
  @ApiParam({ name: 'policyId', description: 'Policy UUID', format: 'uuid' })
  @ApiParam({ name: 'id', description: 'Rule UUID', format: 'uuid' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Rule removed' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'The 0-hour catch-all rule cannot be removed',
  })
  remove(
    @Param('policyId', ParseUUIDPipe) policyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cancellationPolicyRulesService.remove(policyId, id);
  }
}
