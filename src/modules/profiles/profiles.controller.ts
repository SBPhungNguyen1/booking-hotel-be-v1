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
import { ChangePasswordDto } from './dto/change-password.dto.js';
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

  @Patch('change-password')
  @ApiOperation({
    summary: 'Change password',
    description:
      'Changes the password of the authenticated user. The user is resolved ' +
      'from the verified JWT; no user id is accepted in the body. The new ' +
      'password must match confirm_password, follow the same policy as ' +
      'registration, and differ from the current password.',
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Password changed',
    type: ProfileResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Incorrect current password, password mismatch, or the new password ' +
      'is the same as the current password, or a field is invalid',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The authenticated user no longer exists',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Missing or invalid bearer token',
  })
  changePassword(
    @Body() changePasswordDto: ChangePasswordDto,
    @Req() request: RequestWithUser,
  ) {
    return this.profilesService.changePassword(
      request.user.sub,
      changePasswordDto,
    );
  }
}
