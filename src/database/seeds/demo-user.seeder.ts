import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import { hashPassword } from '../../common/utils/password.util.js';
import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { SeedContext } from './seed.context.js';
import {
  DEMO_PASSWORD_ENV,
  DEMO_PASSWORD_FALLBACK,
  EXTRA_USERS,
} from './seed-data.js';
import { logger, seedId } from './seed.utils.js';

/**
 * Adds the development accounts that the existing user seeder does not create.
 * The role seeder and the user seeder stay untouched: this seeder reuses the
 * accounts they create and only adds the missing partners and customers.
 */
export default class DemoUserSeeder implements Seeder {
  private readonly log = logger('DemoUser');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const baseAccounts = [
      { key: 'admin', email: process.env.SEED_ADMIN_EMAIL },
      { key: 'partner1', email: process.env.SEED_PARTNER_EMAIL },
      { key: 'customer1', email: process.env.SEED_CUSTOMER_EMAIL },
    ];

    for (const account of baseAccounts) {
      if (!account.email) {
        throw new Error(
          `[Seeder] Missing seed account email for "${account.key}"`,
        );
      }

      const user = await dataSource.getRepository(UserEntity).findOne({
        where: { email: account.email },
        select: { id: true },
      });

      if (!user) {
        throw new Error(
          `[Seeder] Account "${account.email}" not found. Run the role and user seeders first.`,
        );
      }

      this.context.users.set(account.key, user.id);
    }

    const password = process.env[DEMO_PASSWORD_ENV] ?? DEMO_PASSWORD_FALLBACK;
    const passwordHash = await hashPassword(password);
    let created = 0;

    await dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(UserEntity);
      const roleRepo = manager.getRepository(RoleEntity);

      for (const account of EXTRA_USERS) {
        const existing = await userRepo.findOne({
          where: { email: account.email },
          select: { id: true },
        });

        if (existing) {
          this.context.users.set(account.key, existing.id);
          continue;
        }

        const role = await roleRepo.findOne({
          where: { name: account.role as RoleEnum },
        });

        if (!role) {
          throw new Error(`[Seeder] Role "${account.role}" not found`);
        }

        const user = userRepo.create({
          id: seedId(`user:${account.key}`),
          email: account.email,
          password_hash: passwordHash,
          full_name: account.full_name,
          phone: account.phone,
          is_email_verified: true,
          is_active: true,
          roles: [role],
        });

        const saved = await userRepo.save(user);
        this.context.users.set(account.key, saved.id);
        created += 1;
      }
    });

    this.log.info(
      created === 0
        ? 'additional accounts already present, reused them'
        : `created ${created} additional account(s)`,
    );
  }
}
