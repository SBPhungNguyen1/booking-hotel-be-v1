import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { AmenityEntity } from '../../modules/amenities/entities/amenity.entity.js';
import { CategoryEntity } from '../../modules/categories/entities/category.entity.js';
import { SeedContext } from './seed.context.js';
import { AMENITIES, AMENITY_CATEGORIES } from './seed-data.js';
import { logger, seedId } from './seed.utils.js';

export default class AmenitySeeder implements Seeder {
  private readonly log = logger('Amenity');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    let categories = 0;
    let amenities = 0;

    await dataSource.transaction(async (manager) => {
      const categoryRepo = manager.getRepository(CategoryEntity);
      const amenityRepo = manager.getRepository(AmenityEntity);
      const categoryIds = new Map<string, string>();

      for (const category of AMENITY_CATEGORIES) {
        const existing = await categoryRepo.findOne({
          where: { slug: category.slug },
          select: { id: true },
        });

        if (existing) {
          categoryIds.set(category.key, existing.id);
          continue;
        }

        const saved = await categoryRepo.save(
          categoryRepo.create({
            id: seedId(`amenity-category:${category.key}`),
            name_en: category.name_en,
            name_vi: category.name_vi,
            slug: category.slug,
            icon: category.icon,
            display_order: category.display_order,
          }),
        );

        categoryIds.set(category.key, saved.id);
        categories += 1;
      }

      for (const amenity of AMENITIES) {
        const existing = await amenityRepo.findOne({
          where: { slug: amenity.slug },
          select: { id: true },
        });

        if (existing) {
          this.context.amenities.set(amenity.key, existing.id);
          continue;
        }

        const categoryId = categoryIds.get(amenity.categoryKey);

        if (!categoryId) {
          throw new Error(
            `[Seeder] Missing amenity category "${amenity.categoryKey}"`,
          );
        }

        const saved = await amenityRepo.save(
          amenityRepo.create({
            id: seedId(`amenity:${amenity.key}`),
            category_id: categoryId,
            name_en: amenity.name_en,
            name_vi: amenity.name_vi,
            slug: amenity.slug,
            icon: amenity.icon,
          }),
        );

        this.context.amenities.set(amenity.key, saved.id);
        amenities += 1;
      }
    });

    this.log.info(
      `categories created: ${categories}, amenities created: ${amenities}`,
    );
  }
}
