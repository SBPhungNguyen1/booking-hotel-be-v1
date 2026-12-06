import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { CancellationPoliciesController } from './cancellation-policies.controller.js';
import type { CancellationPoliciesService } from './cancellation-policies.service.js';
import type { CreateCancellationPolicyDto } from './dto/create-cancellation-policy.dto.js';

describe('CancellationPoliciesController', () => {
  const service = {
    getActivePolicy: vi.fn(),
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    activate: vi.fn(),
    remove: vi.fn(),
  };

  let controller: CancellationPoliciesController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CancellationPoliciesController(
      service as unknown as CancellationPoliciesService,
    );
  });

  const handlerOf = (name: string): object =>
    Object.getOwnPropertyDescriptor(
      CancellationPoliciesController.prototype,
      name,
    )!.value as object;

  it('restricts creation and management to admins', () => {
    expect(Reflect.getMetadata(ROLES_KEY, handlerOf('create'))).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerOf('activate'))).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerOf('remove'))).toEqual([
      RoleEnum.ADMIN,
    ]);
  });

  it('exposes the active policy publicly', async () => {
    await controller.findActive();

    expect(service.getActivePolicy).toHaveBeenCalled();
  });

  it('delegates create and update payloads', async () => {
    const dto = {
      name: 'Standard',
      rules: [{ hours_before_checkin: 0, refund_percentage: 0 }],
    } as CreateCancellationPolicyDto;

    await controller.create(dto);
    await controller.update('policy-1', dto);

    expect(service.create).toHaveBeenCalledWith(dto);
    expect(service.update).toHaveBeenCalledWith('policy-1', dto);
  });

  it('delegates activation and deletion', async () => {
    await controller.activate('policy-1');
    await controller.remove('policy-1');

    expect(service.activate).toHaveBeenCalledWith('policy-1');
    expect(service.remove).toHaveBeenCalledWith('policy-1');
  });
});
