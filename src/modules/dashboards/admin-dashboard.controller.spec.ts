import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import type { AdminDashboardService } from './admin-dashboard.service.js';
import type { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto.js';

describe('AdminDashboardController', () => {
  const service = { getDashboard: vi.fn() };
  const request = {
    user: { sub: 'admin-1', roles: [RoleEnum.ADMIN] },
  } as RequestWithUser;

  let controller: AdminDashboardController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new AdminDashboardController(
      service as unknown as AdminDashboardService,
    );
  });

  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminDashboardController)).toEqual([
      RoleEnum.ADMIN,
    ]);
  });

  it('passes the query and authenticated user to the service', async () => {
    const query = { from: '2026-12-01', to: '2026-12-31' };

    await controller.getDashboard(
      query as AdminDashboardQueryDto,
      request,
    );

    expect(service.getDashboard).toHaveBeenCalledWith(query, request.user);
  });
});
