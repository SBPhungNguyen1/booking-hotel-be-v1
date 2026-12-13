import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { PartnerDashboardController } from './partner-dashboard.controller.js';
import type { PartnerDashboardService } from './partner-dashboard.service.js';
import type { PartnerDashboardQueryDto } from './dto/partner-dashboard-query.dto.js';

describe('PartnerDashboardController', () => {
  const service = { getDashboard: vi.fn() };
  const request = {
    user: { sub: 'partner-user-1', roles: [RoleEnum.PARTNER] },
  } as RequestWithUser;

  let controller: PartnerDashboardController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PartnerDashboardController(
      service as unknown as PartnerDashboardService,
    );
  });

  it('is restricted to partners', () => {
    expect(Reflect.getMetadata(ROLES_KEY, PartnerDashboardController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('passes only the query and authenticated user to the service', async () => {
    const query = { from: '2026-12-01', to: '2026-12-31' };

    await controller.getDashboard(
      query as PartnerDashboardQueryDto,
      request,
    );

    expect(service.getDashboard).toHaveBeenCalledWith(query, request.user);
  });
});
