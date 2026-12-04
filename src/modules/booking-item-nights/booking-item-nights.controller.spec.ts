import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BookingItemNightsController } from './booking-item-nights.controller.js';
import type { BookingItemNightsService } from './booking-item-nights.service.js';

describe('BookingItemNightsController', () => {
  const bookingItemNightsService = {
    findByItem: vi.fn(),
  };

  const request = {
    user: { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] },
  } as RequestWithUser;

  let controller: BookingItemNightsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new BookingItemNightsController(
      bookingItemNightsService as unknown as BookingItemNightsService,
    );
  });

  it('is readable by customers and admins only', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, BookingItemNightsController),
    ).toEqual([RoleEnum.CUSTOMER, RoleEnum.ADMIN]);
  });

  it('lists nightly snapshots for the authenticated user', async () => {
    await controller.findAll('booking-1', 'item-1', request);

    expect(bookingItemNightsService.findByItem).toHaveBeenCalledWith(
      'booking-1',
      'item-1',
      request.user,
    );
  });
});
