import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Patch,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { ProfileResponseDto } from './dto/profile-response.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ProfilesService } from './profiles.service.js';

@ApiTags('Profiles')
@ApiBearerAuth()
@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  // Declared before any parameterised route so "me" is never parsed as an id.
  // Authentication is enforced by the global JWT guard; no role is required.
  @Get('me')
  @ApiOperation({
    summary: "Get the authenticated user's personal profile",
    description:
      'The user is resolved from the verified JWT. No user id can be supplied by the client.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Personal profile',
    type: ProfileResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The authenticated user no longer exists',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid bearer token',
  })
  findMe(@Req() request: RequestWithUser) {
    return this.profilesService.findMe(request.user.sub);
  }

  @Patch('me')
  @ApiOperation({
    summary: "Update the authenticated user's personal profile",
    description:
      'Only full_name, phone and avatar_url are mutable. Email, password, ' +
      'verification state, account state, roles and timestamps are rejected ' +
      'as unknown properties by the global validation pipe.',
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Profile updated',
    type: ProfileResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid full name, phone number or avatar URL',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The authenticated user no longer exists',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid bearer token',
  })
  updateMe(
    @Body() updateProfileDto: UpdateProfileDto,
    @Req() request: RequestWithUser,
  ) {
    return this.profilesService.updateMe(request.user.sub, updateProfileDto);
  }
}
