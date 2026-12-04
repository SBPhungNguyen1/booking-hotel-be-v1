import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BookingItemsController } from './booking-items.controller.js';
import type { BookingItemsService } from './booking-items.service.js';

describe('BookingItemsController', () => {
  const bookingItemsService = {
    findByBooking: vi.fn(),
    findOne: vi.fn(),
  };

  const request = {
    user: { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] },
  } as RequestWithUser;

  let controller: BookingItemsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new BookingItemsController(
      bookingItemsService as unknown as BookingItemsService,
    );
  });

  it('is readable by customers and admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, BookingItemsController)).toEqual([
      RoleEnum.CUSTOMER,
      RoleEnum.ADMIN,
    ]);
  });

  it('lists items of a booking for the authenticated user', async () => {
    await controller.findAll('booking-1', request);

    expect(bookingItemsService.findByBooking).toHaveBeenCalledWith(
      'booking-1',
      request.user,
    );
  });

  it('loads one item for the authenticated user', async () => {
    await controller.findOne('booking-1', 'item-1', request);

    expect(bookingItemsService.findOne).toHaveBeenCalledWith(
      'booking-1',
      'item-1',
      request.user,
    );
  });
});
