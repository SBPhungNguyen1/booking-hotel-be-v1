import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateAmenityDto } from './create-amenity.dto.js';
import { QueryAmenityDto } from './query-amenity.dto.js';
import { UpdateAmenityDto } from './update-amenity.dto.js';

const validAmenity = {
  category_id: '550e8400-e29b-41d4-a716-446655440000',
  name_en: 'Wi-Fi',
  name_vi: 'Wi-Fi',
  slug: 'wifi',
  icon: 'wifi',
};

describe('amenity DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(
      plainToInstance(CreateAmenityDto, validAmenity),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires every create field', async () => {
    const errors = await validate(plainToInstance(CreateAmenityDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining([
        'category_id',
        'name_en',
        'name_vi',
        'slug',
        'icon',
      ]),
    );
  });

  it('rejects an invalid category UUID', async () => {
    const errors = await validate(
      plainToInstance(CreateAmenityDto, {
        ...validAmenity,
        category_id: 'not-a-uuid',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('category_id');
  });

  it('rejects empty strings', async () => {
    const errors = await validate(
      plainToInstance(CreateAmenityDto, {
        ...validAmenity,
        name_en: '',
        name_vi: '',
        slug: '',
        icon: '',
      }),
    );

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name_en', 'name_vi', 'slug', 'icon']),
    );
  });

  it('rejects a non-string name', async () => {
    const errors = await validate(
      plainToInstance(CreateAmenityDto, {
        ...validAmenity,
        name_en: 123,
      }),
    );

    expect(errors.map((error) => error.property)).toContain('name_en');
  });

  it('allows an empty UpdateAmenityDto, matching the partial update', async () => {
    const errors = await validate(plainToInstance(UpdateAmenityDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('ignores immutable columns sent in an update body', async () => {
    const dto = plainToInstance(UpdateAmenityDto, {
      name_en: 'Wi-Fi 6',
      id: 'attacker-supplied-id',
      created_at: new Date('2020-01-01T00:00:00.000Z'),
      updated_at: new Date('2020-01-01T00:00:00.000Z'),
      deleted_at: new Date('2020-01-01T00:00:00.000Z'),
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('id');
    expect(dto).not.toHaveProperty('created_at');
    expect(dto).not.toHaveProperty('updated_at');
    expect(dto).not.toHaveProperty('deleted_at');
  });

  it('accepts supported search, filter, sort and order values', async () => {
    const errors = await validate(
      plainToInstance(QueryAmenityDto, {
        page: 1,
        limit: 10,
        search: 'wifi',
        category_id: '550e8400-e29b-41d4-a716-446655440000',
        sort: 'name_en',
        order: 'DESC',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires page and limit for listing', async () => {
    const errors = await validate(plainToInstance(QueryAmenityDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit']),
    );
  });

  it('rejects an invalid category filter UUID', async () => {
    const errors = await validate(
      plainToInstance(QueryAmenityDto, {
        page: 1,
        limit: 10,
        category_id: 'not-a-uuid',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('category_id');
  });

  it('rejects an unsupported sort field', async () => {
    const errors = await validate(
      plainToInstance(QueryAmenityDto, {
        page: 1,
        limit: 10,
        sort: 'icon',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('sort');
  });

  it('rejects an unsupported sort order', async () => {
    const errors = await validate(
      plainToInstance(QueryAmenityDto, {
        page: 1,
        limit: 10,
        order: 'SIDEWAYS',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('order');
  });
});
