import {
  Controller,
  Get,
  HttpStatus,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Roles } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { PartnerDashboardQueryDto } from './dto/partner-dashboard-query.dto.js';
import { PartnerDashboardResponseDto } from './dto/partner-dashboard-response.dto.js';
import { PartnerDashboardService } from './partner-dashboard.service.js';

@ApiTags('Partner Dashboard')
@ApiBearerAuth()
@Roles(RoleEnum.PARTNER)
@Controller('partner/dashboard')
export class PartnerDashboardController {
  constructor(
    private readonly partnerDashboardService: PartnerDashboardService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Get the authenticated partner's dashboard (PARTNER only)",
    description:
      'Every metric is restricted to hotels owned by the authenticated partner. ' +
      'Ownership comes from the access token, never from query parameters. Booking and payment ' +
      'attempt counts use creation time. Revenue uses captured payments: status SUCCESS, with ' +
      'CASH only after it was collected. Revenue is net of reserved or completed refunds and is ' +
      'reported per currency; currencies are never combined. All dates use the ' +
      'Asia/Ho_Chi_Minh business timezone and both period bounds are inclusive.',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    example: '2026-12-01',
    description:
      'Start date in YYYY-MM-DD format (inclusive). Defaults to the first day of the current month.',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    example: '2026-12-31',
    description:
      'End date in YYYY-MM-DD format (inclusive). Defaults to today in Asia/Ho_Chi_Minh.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Partner overview, booking, payment, revenue and hotel statistics',
    type: PartnerDashboardResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date format or a start date after the end date',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid access token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user is not a PARTNER',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The authenticated user has no partner profile',
  })
  getDashboard(
    @Query() query: PartnerDashboardQueryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.partnerDashboardService.getDashboard(query, request.user);
  }
}
