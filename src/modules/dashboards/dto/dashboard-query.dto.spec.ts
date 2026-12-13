import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { DashboardQueryDto } from './dashboard-query.dto.js';

describe('DashboardQueryDto', () => {
  it('accepts valid optional calendar dates', async () => {
    const dto = plainToInstance(DashboardQueryDto, {
      from: '2026-12-01',
      to: '2026-12-31',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepts an empty query', async () => {
    const dto = plainToInstance(DashboardQueryDto, {});

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects impossible dates and wrong formats', async () => {
    const impossible = plainToInstance(DashboardQueryDto, {
      from: '2026-02-30',
    });
    const wrongFormat = plainToInstance(DashboardQueryDto, {
      to: '31-12-2026',
    });

    expect((await validate(impossible)).length).toBeGreaterThan(0);
    expect((await validate(wrongFormat)).length).toBeGreaterThan(0);
  });
});
