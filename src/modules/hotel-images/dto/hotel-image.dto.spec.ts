import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateHotelImageDto } from './create-hotel-image.dto.js';
import { UpdateHotelImageDto } from './update-hotel-image.dto.js';

const propertyNames = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

describe('hotel image DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'https://example.com/hotel-image.jpg',
        is_thumbnail: true,
        display_order: 0,
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('accepts omitted optional fields', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'https://example.com/hotel-image.jpg',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires a valid HTTP(S) URL', async () => {
    const missing = await validate(plainToInstance(CreateHotelImageDto, {}));
    const invalid = await validate(
      plainToInstance(CreateHotelImageDto, { image_url: 'not-a-url' }),
    );
    const wrongProtocol = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'ftp://example.com/image.jpg',
      }),
    );

    expect(propertyNames(missing)).toContain('image_url');
    expect(propertyNames(invalid)).toContain('image_url');
    expect(propertyNames(wrongProtocol)).toContain('image_url');
  });

  it('rejects a non-boolean thumbnail flag', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'https://example.com/hotel-image.jpg',
        is_thumbnail: 'yes',
      }),
    );

    expect(propertyNames(errors)).toContain('is_thumbnail');
  });

  it('rejects a negative or non-integer display order', async () => {
    const negative = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'https://example.com/hotel-image.jpg',
        display_order: -1,
      }),
    );
    const fractional = await validate(
      plainToInstance(CreateHotelImageDto, {
        image_url: 'https://example.com/hotel-image.jpg',
        display_order: 1.5,
      }),
    );

    expect(propertyNames(negative)).toContain('display_order');
    expect(propertyNames(fractional)).toContain('display_order');
  });

  it('allows an empty update payload', async () => {
    const errors = await validate(plainToInstance(UpdateHotelImageDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('accepts partial update fields', async () => {
    const errors = await validate(
      plainToInstance(UpdateHotelImageDto, {
        image_url: 'https://example.com/updated.jpg',
        display_order: 3,
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('strips ownership fields and the thumbnail flag from updates', async () => {
    const dto = plainToInstance(UpdateHotelImageDto, {
      display_order: 1,
      hotel_id: 'another-hotel',
      is_thumbnail: true,
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('hotel_id');
    expect(dto).not.toHaveProperty('is_thumbnail');
  });
});
