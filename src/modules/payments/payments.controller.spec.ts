import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { PaymentsController } from './payments.controller.js';
import type { PaymentsService } from './payments.service.js';

describe('PaymentsController', () => {
  const paymentsService = {
    findForBooking: vi.fn(),
    findOne: vi.fn(),
  };

  const request = {
    user: { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] },
  } as RequestWithUser;

  let controller: PaymentsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PaymentsController(
      paymentsService as unknown as PaymentsService,
    );
  });

  it('is readable by customers and admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, PaymentsController)).toEqual([
      RoleEnum.CUSTOMER,
      RoleEnum.ADMIN,
    ]);
  });

  it('lists payments of a booking for the authenticated user', async () => {
    await controller.findByBooking('booking-1', request);

    expect(paymentsService.findForBooking).toHaveBeenCalledWith(
      'booking-1',
      request.user,
    );
  });

  it('loads one payment for the authenticated user', async () => {
    await controller.findOne('payment-1', request);

    expect(paymentsService.findOne).toHaveBeenCalledWith(
      'payment-1',
      request.user,
    );
  });
});
