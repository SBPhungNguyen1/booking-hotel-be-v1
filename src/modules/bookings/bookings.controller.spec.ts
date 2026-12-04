import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { BookingsController } from './bookings.controller.js';
import type { BookingsService } from './bookings.service.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';
import type { QueryBookingDto } from './dto/query-booking.dto.js';

describe('BookingsController', () => {
  const bookingsService = {
    create: vi.fn(),
    findMyBookings: vi.fn(),
    findOne: vi.fn(),
    cancel: vi.fn(),
  };

  const request = {
    user: { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] },
  } as RequestWithUser;

  let controller: BookingsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new BookingsController(
      bookingsService as unknown as BookingsService,
    );
  });

  it('is restricted to customers', () => {
    expect(Reflect.getMetadata(ROLES_KEY, BookingsController)).toEqual([
      RoleEnum.CUSTOMER,
    ]);
  });

  it('creates a booking for the authenticated user', async () => {
    const dto = { hotel_id: 'hotel-1' } as CreateBookingDto;

    await controller.create(dto, request);

    expect(bookingsService.create).toHaveBeenCalledWith(dto, request.user);
  });

  it('lists only the authenticated customer bookings', async () => {
    const query = { page: 1, limit: 10 } as QueryBookingDto;

    await controller.findMy(query, request);

    expect(bookingsService.findMyBookings).toHaveBeenCalledWith(
      query,
      request.user,
    );
  });

  it('loads one booking for the authenticated user', async () => {
    await controller.findOne('booking-1', request);

    expect(bookingsService.findOne).toHaveBeenCalledWith(
      'booking-1',
      request.user,
    );
  });

  it('cancels a booking for the authenticated user', async () => {
    await controller.cancel('booking-1', request);

    expect(bookingsService.cancel).toHaveBeenCalledWith(
      'booking-1',
      request.user,
    );
  });
});
