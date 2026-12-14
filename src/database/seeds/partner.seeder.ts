import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { PartnerEntity } from '../../modules/partners/entities/partner.entity.js';
import { SeedContext } from './seed.context.js';
import { PARTNER_PROFILES } from './seed-data.js';
import { logger, seedId } from './seed.utils.js';

/**
 * Every hotel needs an owning partner profile. The user seeder creates the
 * partner user but not its profile row, so this seeder adds the missing
 * profiles and reuses the ones that already exist.
 */
export default class PartnerSeeder implements Seeder {
  private readonly log = logger('Partner');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    let created = 0;

    await dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(PartnerEntity);

      for (const profile of PARTNER_PROFILES) {
        const userId = this.context.userId(profile.userKey);

        const existing = await repo.findOne({
          where: { user_id: userId },
          select: { id: true },
        });

        if (existing) {
          this.context.partners.set(profile.key, existing.id);
          continue;
        }

        const partner = repo.create({
          id: seedId(`partner:${profile.key}`),
          user_id: userId,
          business_name: profile.business_name,
          business_phone: profile.business_phone,
          business_email: profile.business_email,
          tax_code: profile.tax_code,
        });

        const saved = await repo.save(partner);
        this.context.partners.set(profile.key, saved.id);
        created += 1;
      }
    });

    this.log.info(
      created === 0
        ? 'partner profiles already present, reused them'
        : `created ${created} partner profile(s)`,
    );
  }
}
