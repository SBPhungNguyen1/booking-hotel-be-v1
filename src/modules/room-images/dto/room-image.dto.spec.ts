import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateRoomImageDto } from './create-room-image.dto.js';
import { ReorderRoomImagesDto } from './reorder-room-images.dto.js';
import { UpdateRoomImageDto } from './update-room-image.dto.js';

const propertyNames = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

describe('room image DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(
      plainToInstance(CreateRoomImageDto, {
        image_url: 'https://example.com/room-image.jpg',
        display_order: 0,
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('accepts an omitted display order', async () => {
    const errors = await validate(
      plainToInstance(CreateRoomImageDto, {
        image_url: 'https://example.com/room-image.jpg',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires a valid HTTP(S) URL', async () => {
    const missing = await validate(plainToInstance(CreateRoomImageDto, {}));
    const empty = await validate(
      plainToInstance(CreateRoomImageDto, { image_url: '   ' }),
    );
    const invalid = await validate(
      plainToInstance(CreateRoomImageDto, { image_url: 'not-a-url' }),
    );
    const wrongProtocol = await validate(
      plainToInstance(CreateRoomImageDto, {
        image_url: 'ftp://example.com/image.jpg',
      }),
    );

    expect(propertyNames(missing)).toContain('image_url');
    expect(propertyNames(empty)).toContain('image_url');
    expect(propertyNames(invalid)).toContain('image_url');
    expect(propertyNames(wrongProtocol)).toContain('image_url');
  });

  it('rejects a negative or non-integer display order', async () => {
    const negative = await validate(
      plainToInstance(CreateRoomImageDto, {
        image_url: 'https://example.com/room-image.jpg',
        display_order: -1,
      }),
    );
    const fractional = await validate(
      plainToInstance(CreateRoomImageDto, {
        image_url: 'https://example.com/room-image.jpg',
        display_order: 1.5,
      }),
    );

    expect(propertyNames(negative)).toContain('display_order');
    expect(propertyNames(fractional)).toContain('display_order');
  });

  it('accepts an empty update payload and partial fields', async () => {
    const empty = await validate(plainToInstance(UpdateRoomImageDto, {}));
    const partial = await validate(
      plainToInstance(UpdateRoomImageDto, {
        image_url: 'https://example.com/updated.jpg',
        display_order: 3,
      }),
    );

    expect(empty).toHaveLength(0);
    expect(partial).toHaveLength(0);
  });

  it('strips ownership fields from updates', async () => {
    const dto = plainToInstance(UpdateRoomImageDto, {
      display_order: 1,
      room_type_id: 'another-room',
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('room_type_id');
  });

  it('accepts a valid reorder payload', async () => {
    const errors = await validate(
      plainToInstance(ReorderRoomImagesDto, {
        items: [
          { id: '3f8f3c2e-1b1a-4c4e-9f3b-2a1b2c3d4e5f', display_order: 0 },
          { id: '4f8f3c2e-1b1a-4c4e-9f3b-2a1b2c3d4e5f', display_order: 1 },
        ],
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects empty, non-array, invalid UUID and negative order reorder payloads', async () => {
    const empty = await validate(
      plainToInstance(ReorderRoomImagesDto, { items: [] }),
    );
    const notArray = await validate(
      plainToInstance(ReorderRoomImagesDto, { items: 'nope' }),
    );
    const invalidId = await validate(
      plainToInstance(ReorderRoomImagesDto, {
        items: [{ id: 'not-a-uuid', display_order: 0 }],
      }),
    );
    const negative = await validate(
      plainToInstance(ReorderRoomImagesDto, {
        items: [
          {
            id: '3f8f3c2e-1b1a-4c4e-9f3b-2a1b2c3d4e5f',
            display_order: -1,
          },
        ],
      }),
    );

    expect(propertyNames(empty)).toContain('items');
    expect(propertyNames(notArray)).toContain('items');
    expect(propertyNames(invalidId)).toContain('items');
    expect(propertyNames(negative)).toContain('items');
  });
});
