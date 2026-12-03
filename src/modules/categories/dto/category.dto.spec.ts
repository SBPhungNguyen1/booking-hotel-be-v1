import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateCategoryDto } from './create-category.dto.js';
import { QueryCategoryDto } from './query-category.dto.js';
import { UpdateCategoryDto } from './update-category.dto.js';

const validCategory = {
  name_en: 'Internet',
  name_vi: 'Internet',
  slug: 'internet',
  icon: 'wifi',
  display_order: 0,
};

describe('category DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(
      plainToInstance(CreateCategoryDto, validCategory),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires every create field', async () => {
    const errors = await validate(plainToInstance(CreateCategoryDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining([
        'name_en',
        'name_vi',
        'slug',
        'icon',
        'display_order',
      ]),
    );
  });

  it('rejects empty strings', async () => {
    const errors = await validate(
      plainToInstance(CreateCategoryDto, {
        ...validCategory,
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

  it('rejects a negative display_order', async () => {
    const errors = await validate(
      plainToInstance(CreateCategoryDto, {
        ...validCategory,
        display_order: -1,
      }),
    );

    expect(errors.map((error) => error.property)).toContain('display_order');
  });

  it('rejects a non-integer display_order', async () => {
    const errors = await validate(
      plainToInstance(CreateCategoryDto, {
        ...validCategory,
        display_order: 1.5,
      }),
    );

    expect(errors.map((error) => error.property)).toContain('display_order');
  });

  it('rejects a non-string name', async () => {
    const errors = await validate(
      plainToInstance(CreateCategoryDto, {
        ...validCategory,
        name_en: 123,
      }),
    );

    expect(errors.map((error) => error.property)).toContain('name_en');
  });

  it('allows an empty UpdateCategoryDto, matching the partial update', async () => {
    const errors = await validate(plainToInstance(UpdateCategoryDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('ignores immutable columns sent in an update body', async () => {
    const dto = plainToInstance(UpdateCategoryDto, {
      name_en: 'Wi-Fi',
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

  it('accepts supported search, sort and order values', async () => {
    const errors = await validate(
      plainToInstance(QueryCategoryDto, {
        page: 1,
        limit: 10,
        search: 'internet',
        sort: 'name_en',
        order: 'DESC',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires page and limit for listing', async () => {
    const errors = await validate(plainToInstance(QueryCategoryDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit']),
    );
  });

  it('rejects an unsupported sort field', async () => {
    const errors = await validate(
      plainToInstance(QueryCategoryDto, {
        page: 1,
        limit: 10,
        sort: 'icon',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('sort');
  });

  it('rejects an unsupported sort order', async () => {
    const errors = await validate(
      plainToInstance(QueryCategoryDto, {
        page: 1,
        limit: 10,
        order: 'SIDEWAYS',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('order');
  });
});
