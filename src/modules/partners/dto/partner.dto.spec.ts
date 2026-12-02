import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreatePartnerDto } from './create-partner.dto.js';
import { QueryPartnerDto } from './query-partner.dto.js';
import { UpdatePartnerDto } from './update-partner.dto.js';

describe('partner DTOs', () => {
  it('accepts a create payload with only business_name', async () => {
    const errors = await validate(
      plainToInstance(CreatePartnerDto, { business_name: 'Sunrise Hotel' }),
    );

    expect(errors).toHaveLength(0);
  });

  it('accepts every optional business field', async () => {
    const errors = await validate(
      plainToInstance(CreatePartnerDto, {
        business_name: 'Sunrise Hotel',
        business_phone: '0901234567',
        business_email: 'contact@sunrisehotel.com',
        tax_code: '0312345678',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires business_name', async () => {
    const errors = await validate(plainToInstance(CreatePartnerDto, {}));

    expect(errors.map((error) => error.property)).toContain('business_name');
  });

  it('rejects an invalid business email', async () => {
    const errors = await validate(
      plainToInstance(CreatePartnerDto, {
        business_name: 'Sunrise Hotel',
        business_email: 'not-an-email',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('business_email');
  });

  it('rejects values longer than the entity columns allow', async () => {
    const errors = await validate(
      plainToInstance(CreatePartnerDto, {
        business_name: 'a'.repeat(256),
        business_phone: '1'.repeat(21),
        tax_code: '1'.repeat(51),
      }),
    );

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['business_name', 'business_phone', 'tax_code']),
    );
  });

  it('allows an empty UpdatePartnerDto, matching the partial update', async () => {
    const errors = await validate(plainToInstance(UpdatePartnerDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('ignores immutable columns sent in an update body', async () => {
    const dto = plainToInstance(UpdatePartnerDto, {
      business_name: 'Renamed Hotel',
      id: 'attacker-supplied-id',
      user_id: 'attacker-supplied-user',
      created_at: new Date('2020-01-01T00:00:00.000Z'),
      updated_at: new Date('2020-01-01T00:00:00.000Z'),
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('id');
    expect(dto).not.toHaveProperty('user_id');
    expect(dto).not.toHaveProperty('created_at');
    expect(dto).not.toHaveProperty('updated_at');
  });

  it('requires page and limit for listing', async () => {
    const errors = await validate(plainToInstance(QueryPartnerDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit']),
    );
  });

  it('accepts listing filters', async () => {
    const errors = await validate(
      plainToInstance(QueryPartnerDto, {
        page: 1,
        limit: 10,
        business_name: 'sun',
        business_email: 'hotel.com',
        business_phone: '0901',
        tax_code: '0312',
      }),
    );

    expect(errors).toHaveLength(0);
  });
});
