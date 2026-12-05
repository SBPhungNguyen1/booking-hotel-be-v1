import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import { IS_OPTIONAL_AUTH_KEY } from '../../../common/decorators/optional-auth.decorator.js';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { JwtAuthGuard } from './auth.guard.js';

describe('JwtAuthGuard', () => {
  const getAllAndOverride = vi.fn();
  const reflector = { getAllAndOverride } as unknown as Reflector;

  let guard: JwtAuthGuard;

  const contextFor = (authorization?: string): ExecutionContext =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization } }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    vi.clearAllMocks();
    guard = new JwtAuthGuard(reflector);
  });

  it('allows public routes without authentication', () => {
    getAllAndOverride.mockReturnValueOnce(true);

    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('allows anonymous access to optional-auth routes without credentials', () => {
    getAllAndOverride.mockReturnValueOnce(undefined).mockReturnValueOnce(true);

    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('treats a non-bearer authorization header as anonymous on optional routes', () => {
    getAllAndOverride.mockReturnValueOnce(undefined).mockReturnValueOnce(true);

    expect(guard.canActivate(contextFor('Basic credentials'))).toBe(true);
  });

  it('reads the public and optional-auth metadata from the handler and class', async () => {
    getAllAndOverride.mockReturnValueOnce(undefined).mockReturnValueOnce(true);

    await guard.canActivate(contextFor());

    expect(getAllAndOverride).toHaveBeenNthCalledWith(1, IS_PUBLIC_KEY, [
      undefined,
      undefined,
    ]);
    expect(getAllAndOverride).toHaveBeenNthCalledWith(2, IS_OPTIONAL_AUTH_KEY, [
      undefined,
      undefined,
    ]);
  });
});
