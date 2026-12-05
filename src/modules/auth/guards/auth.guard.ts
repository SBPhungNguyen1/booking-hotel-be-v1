import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { IS_OPTIONAL_AUTH_KEY } from '../../../common/decorators/optional-auth.decorator.js';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const isOptional = this.reflector.getAllAndOverride<boolean>(
      IS_OPTIONAL_AUTH_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!isOptional) {
      return super.canActivate(context);
    }

    const request = context.switchToHttp().getRequest<Request>();
    const authorization = request.headers.authorization;

    // Anonymous access is allowed. When credentials are supplied they are
    // verified by the same JWT strategy as every protected route, so an
    // invalid or revoked token still fails instead of silently degrading to
    // public visibility.
    if (!authorization || !/^Bearer\s+\S+/i.test(authorization)) {
      return true;
    }

    return super.canActivate(context);
  }
}
