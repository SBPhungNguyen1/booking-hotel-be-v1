import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { HotelImageEntity } from '../../modules/hotel-images/entities/hotel-image.entity.js';
import { HotelEntity } from '../../modules/hotels/entities/hotel.entity.js';
import { SeedContext } from './seed.context.js';
import { HOTELS } from './seed-data.js';
import { addDays, instantAt, logger, seedId, today } from './seed.utils.js';

// Development-only placeholder images. The media module stores an absolute URL
// in image_url, so a public placeholder service keeps every listing usable
// without uploading anything to the production ImageKit account.
function placeholderImage(slug: string, index: number): string {
  return `https://picsum.photos/seed/${slug}-${index}/1200/800`;
}

export default class HotelSeeder implements Seeder {
  private readonly log = logger('Hotel');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    let created = 0;
    let images = 0;
    let amenityLinks = 0;

    await dataSource.transaction(async (manager) => {
      const hotelRepo = manager.getRepository(HotelEntity);
      const imageRepo = manager.getRepository(HotelImageEntity);
      const adminId = this.context.userId('admin');

      for (const [hotelIndex, hotel] of HOTELS.entries()) {
        const partnerId = this.context.partnerId(hotel.partnerKey);

        const existing = await hotelRepo.findOne({
          where: { slug: hotel.slug },
          withDeleted: true,
          select: { id: true },
        });

        let hotelId: string;

        if (existing) {
          hotelId = existing.id;
        } else {
          const saved = await hotelRepo.save(
            hotelRepo.create({
              id: seedId(`hotel:${hotel.key}`),
              partner_id: partnerId,
              name: hotel.name,
              slug: hotel.slug,
              description: hotel.description,
              hotel_type: hotel.hotel_type,
              star_rating: hotel.star_rating,
              address: hotel.address,
              ward: hotel.ward,
              district: hotel.district,
              city: hotel.city,
              country: hotel.country,
              latitude: hotel.latitude,
              longitude: hotel.longitude,
              check_in_time: hotel.check_in_time,
              check_out_time: hotel.check_out_time,
              status: hotel.status,
              rejection_reason: hotel.rejection_reason ?? null,
              approved_by_id:
                hotel.status === HotelStatus.APPROVED ? adminId : null,
              approved_at:
                hotel.status === HotelStatus.APPROVED
                  ? instantAt(addDays(today(), -180), '09:00:00')
                  : null,
            }),
          );

          hotelId = saved.id;
          created += 1;
        }

        this.context.hotels.set(hotel.key, hotelId);

        const amenityIds = hotel.amenityKeys.map((key) =>
          this.context.require(this.context.amenities, key, 'amenity'),
        );

        if (amenityIds.length > 0) {
          const countLinks = async (): Promise<number> => {
            const row = await manager
              .createQueryBuilder()
              .select('COUNT(*)', 'count')
              .from('hotel_amenities', 'link')
              .where('link.hotel_id = :hotelId', { hotelId })
              .getRawOne<{ count: string }>();

            return Number(row?.count ?? 0);
          };

          const before = await countLinks();

          await manager
            .createQueryBuilder()
            .insert()
            .into('hotel_amenities')
            .values(
              amenityIds.map((amenityId) => ({
                hotel_id: hotelId,
                amenity_id: amenityId,
              })),
            )
            .orIgnore()
            .execute();

          amenityLinks += (await countLinks()) - before;
        }

        const imageCount = await imageRepo.count({
          where: { hotel_id: hotelId },
        });

        if (imageCount === 0) {
          // 3-5 images per hotel, varied deterministically by catalog
          // position so neighbouring hotels do not share an image count.
          const imageTotal = 3 + (hotelIndex % 3);
          const rows = Array.from({ length: imageTotal }, (_, index) =>
            imageRepo.create({
              id: seedId(`hotel-image:${hotel.key}:${index}`),
              hotel_id: hotelId,
              image_url: placeholderImage(hotel.slug, index + 1),
              is_thumbnail: index === 0,
              display_order: index,
            }),
          );

          await imageRepo.save(rows);
          images += rows.length;
        }
      }
    });

    this.log.info(
      `hotels created: ${created}, images created: ${images}, amenity links: ${amenityLinks}`,
    );
  }
}
