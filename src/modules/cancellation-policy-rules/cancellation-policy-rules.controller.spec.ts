import { Test, TestingModule } from '@nestjs/testing';

import { CancellationPolicyRulesController } from './cancellation-policy-rules.controller.js';
import { CancellationPolicyRulesService } from './cancellation-policy-rules.service.js';

describe('CancellationPolicyRulesController', () => {
  let controller: CancellationPolicyRulesController;

  const service = {
    findAll: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CancellationPolicyRulesController],
      providers: [
        { provide: CancellationPolicyRulesService, useValue: service },
      ],
    }).compile();

    controller = module.get<CancellationPolicyRulesController>(
      CancellationPolicyRulesController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates listing rules to the service', async () => {
    service.findAll.mockResolvedValue([]);

    await controller.findAll('policy-1');

    expect(service.findAll).toHaveBeenCalledWith('policy-1');
  });
});
