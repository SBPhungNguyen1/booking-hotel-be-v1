import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import {
  AdminCashController,
  PartnerCashController,
} from './cash-collection.controller.js';
import type { PaymentsService } from './payments.service.js';

describe('cash collection controllers', () => {
  const paymentsService = {
    findForBooking: vi.fn(),
    findForBookingAsAdmin: vi.fn(),
    confirmCashCollection: vi.fn(),
  };

  const requestFor = (roles: RoleEnum[]): RequestWithUser =>
    ({ user: { sub: 'user-1', roles } }) as RequestWithUser;

  const adminRequest = requestFor([RoleEnum.ADMIN]);
  const partnerRequest = requestFor([RoleEnum.PARTNER]);
  const customerRequest = requestFor([RoleEnum.CUSTOMER]);

  const contextFor = (
    controller: object,
    handler: (...args: never[]) => unknown,
    user: unknown,
  ): ExecutionContext =>
    ({
      getHandler: () => handler,
      getClass: () => controller.constructor,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;

  const guard = new RolesGuard(new Reflector());

  let partnerController: PartnerCashController;
  let adminController: AdminCashController;

  beforeEach(() => {
    vi.clearAllMocks();
    partnerController = new PartnerCashController(
      paymentsService as unknown as PaymentsService,
    );
    adminController = new AdminCashController(
      paymentsService as unknown as PaymentsService,
    );
  });

  it('marks the admin routes as ADMIN only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminCashController)).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, PartnerCashController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('lets an admin pass the role guard and rejects other roles', () => {
    const handler = adminController.findByBooking.bind(adminController);
    const context = (user: unknown) =>
      contextFor(adminController, handler, user);

    expect(guard.canActivate(context(adminRequest.user))).toBe(true);
    expect(guard.canActivate(context(partnerRequest.user))).toBe(false);
    expect(guard.canActivate(context(customerRequest.user))).toBe(false);
    expect(guard.canActivate(context(undefined))).toBe(false);
  });

  it('lists the payments of any booking through the admin read', async () => {
    await adminController.findByBooking('booking-1', adminRequest);

    expect(paymentsService.findForBookingAsAdmin).toHaveBeenCalledWith(
      'booking-1',
      adminRequest.user,
    );
    expect(paymentsService.findForBooking).not.toHaveBeenCalled();
  });

  it('keeps the partner list scoped by the shared ownership-checked read', async () => {
    await partnerController.findByBooking('booking-1', partnerRequest);

    expect(paymentsService.findForBooking).toHaveBeenCalledWith(
      'booking-1',
      partnerRequest.user,
    );
    expect(paymentsService.findForBookingAsAdmin).not.toHaveBeenCalled();
  });

  it('delegates cash confirmation with the authenticated user', async () => {
    await adminController.confirmCash('booking-1', 'payment-1', adminRequest);
    await partnerController.confirmCash('booking-1', 'payment-2', partnerRequest);

    expect(paymentsService.confirmCashCollection).toHaveBeenNthCalledWith(
      1,
      'booking-1',
      'payment-1',
      adminRequest.user,
    );
    expect(paymentsService.confirmCashCollection).toHaveBeenNthCalledWith(
      2,
      'booking-1',
      'payment-2',
      partnerRequest.user,
    );
  });
});
