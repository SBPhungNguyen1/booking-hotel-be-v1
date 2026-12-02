import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '../../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../../common/enums/roles.enum.js';
import { RolesGuard } from './roles.guard.js';

describe('RolesGuard', () => {
  const getAllAndOverride = vi.fn();
  const reflector = { getAllAndOverride } as unknown as Reflector;

  let guard: RolesGuard;

  const contextFor = (user: unknown): ExecutionContext =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    vi.clearAllMocks();
    guard = new RolesGuard(reflector);
  });

  it('allows the request when no roles are required', () => {
    getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(contextFor(undefined))).toBe(true);
  });

  it('uses any-of semantics for the roles array in the JWT', () => {
    getAllAndOverride.mockReturnValue([RoleEnum.ADMIN, RoleEnum.PARTNER]);

    expect(guard.canActivate(contextFor({ roles: [RoleEnum.PARTNER] }))).toBe(
      true,
    );
    expect(guard.canActivate(contextFor({ roles: [RoleEnum.ADMIN] }))).toBe(
      true,
    );
    expect(
      guard.canActivate(
        contextFor({ roles: [RoleEnum.ADMIN, RoleEnum.PARTNER] }),
      ),
    ).toBe(true);
  });

  it('supports the legacy singular role claim', () => {
    getAllAndOverride.mockReturnValue([RoleEnum.ADMIN]);

    expect(guard.canActivate(contextFor({ role: RoleEnum.ADMIN }))).toBe(true);
  });

  it('rejects users without any required role', () => {
    getAllAndOverride.mockReturnValue([RoleEnum.ADMIN]);

    expect(guard.canActivate(contextFor({ roles: [RoleEnum.CUSTOMER] }))).toBe(
      false,
    );
    expect(guard.canActivate(contextFor(undefined))).toBe(false);
  });

  it('reads the roles metadata from the handler and the class', () => {
    getAllAndOverride.mockReturnValue([RoleEnum.ADMIN]);

    guard.canActivate(contextFor({ roles: [RoleEnum.ADMIN] }));

    expect(getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      undefined,
      undefined,
    ]);
  });
});
