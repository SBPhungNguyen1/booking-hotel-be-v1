import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { AdminBookingsController } from './admin-bookings.controller.js';
import type { BookingsService } from './bookings.service.js';
import type { QueryAdminBookingDto } from './dto/query-admin-booking.dto.js';

describe('AdminBookingsController', () => {
  const bookingsService = {
    adminFindAll: vi.fn(),
    adminFindOne: vi.fn(),
  };

  const request = {
    user: { sub: 'admin-1', roles: [RoleEnum.ADMIN] },
  } as RequestWithUser;

  let controller: AdminBookingsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new AdminBookingsController(
      bookingsService as unknown as BookingsService,
    );
  });

  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminBookingsController)).toEqual([
      RoleEnum.ADMIN,
    ]);
  });

  it('lists bookings through the admin service path', async () => {
    const query = { page: 1, limit: 10 } as QueryAdminBookingDto;

    await controller.findAll(query, request);

    expect(bookingsService.adminFindAll).toHaveBeenCalledWith(
      query,
      request.user,
    );
  });

  it('loads a booking through the admin service path', async () => {
    await controller.findOne('booking-1', request);

    expect(bookingsService.adminFindOne).toHaveBeenCalledWith(
      'booking-1',
      request.user,
    );
  });
});
