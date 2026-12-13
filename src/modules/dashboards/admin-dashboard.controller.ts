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
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto.js';
import { AdminDashboardResponseDto } from './dto/admin-dashboard-response.dto.js';
import { AdminDashboardService } from './admin-dashboard.service.js';

@ApiTags('Admin Dashboard')
@ApiBearerAuth()
@Roles(RoleEnum.ADMIN)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(
    private readonly adminDashboardService: AdminDashboardService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get the platform-wide dashboard (ADMIN only)',
    description:
      'Booking counts and payment attempt counts use creation time. Revenue uses captured payments: ' +
      'status SUCCESS, with CASH only after it was collected. Revenue is net of reserved or completed ' +
      'refunds and is reported per currency; currencies are never combined. All dates use the ' +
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
    description: 'Global overview, booking, payment and revenue statistics',
    type: AdminDashboardResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid date format or a start date after the end date',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid access token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The authenticated user is not an ADMIN',
  })
  getDashboard(
    @Query() query: AdminDashboardQueryDto,
    @Req() request: RequestWithUser,
  ) {
    return this.adminDashboardService.getDashboard(query, request.user);
  }
}
