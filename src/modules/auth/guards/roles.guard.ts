import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../../common/enums/roles.enum.js';

interface JwtUser {
  role?: string;
  roles?: string[];
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleEnum[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: JwtUser }>();

    // The JWT carries every role the user has, so any-of is the semantics.
    // The singular claim is kept for tokens issued before roles became an array.
    const userRoles = user?.roles?.length
      ? user.roles
      : user?.role
        ? [user.role]
        : [];

    return requiredRoles.some((role) => userRoles.includes(role));
  }
}
