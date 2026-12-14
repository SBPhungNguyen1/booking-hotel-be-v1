import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { RoomImageEntity } from '../../modules/room-images/entities/room-image.entity.js';
import { RoomEntity } from '../../modules/rooms/entities/room.entity.js';
import { SeedContext } from './seed.context.js';
import { HOTELS, ROOM_TYPES } from './seed-data.js';
import { logger, seedId } from './seed.utils.js';

function roomImageUrl(roomKey: string, index: number): string {
  return `https://picsum.photos/seed/${roomKey}-room-${index}/1200/800`;
}

export default class RoomTypeSeeder implements Seeder {
  private readonly log = logger('RoomType');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const hotelSlugByKey = new Map(HOTELS.map((hotel) => [hotel.key, hotel.slug]));
    let created = 0;
    let images = 0;

    await dataSource.transaction(async (manager) => {
      const roomRepo = manager.getRepository(RoomEntity);
      const imageRepo = manager.getRepository(RoomImageEntity);

      for (const room of ROOM_TYPES) {
        const hotelId = this.context.hotelId(room.hotelKey);

        const existing = await roomRepo.findOne({
          where: { hotel_id: hotelId, name: room.name },
          select: { id: true },
        });

        let roomId: string;

        if (existing) {
          roomId = existing.id;
        } else {
          const saved = await roomRepo.save(
            roomRepo.create({
              id: seedId(`room-type:${room.key}`),
              hotel_id: hotelId,
              name: room.name,
              description: room.description,
              max_adults: room.maxAdults,
              max_children: room.maxChildren,
              bed_type: room.bedType,
              room_size: room.roomSize,
              total_rooms: room.totalRooms,
              base_price: room.basePrice,
              currency: 'VND',
              is_active: room.isActive,
            }),
          );

          roomId = saved.id;
          created += 1;
        }

        this.context.roomTypes.set(room.key, roomId);

        const imageCount = await imageRepo.count({
          where: { room_type_id: roomId },
        });

        if (imageCount === 0) {
          const urlKey = hotelSlugByKey.get(room.hotelKey) ?? room.key;
          const rows = [0, 1].map((index) =>
            imageRepo.create({
              id: seedId(`room-image:${room.key}:${index}`),
              room_type_id: roomId,
              image_url: roomImageUrl(urlKey, index + 1),
              display_order: index,
            }),
          );

          await imageRepo.save(rows);
          images += rows.length;
        }
      }
    });

    this.log.info(`room types created: ${created}, images created: ${images}`);
  }
}
