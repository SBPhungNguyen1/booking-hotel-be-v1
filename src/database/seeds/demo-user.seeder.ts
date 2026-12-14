import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import { hashPassword } from '../../common/utils/password.util.js';
import { RoleEntity } from '../../modules/roles/entities/role.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { SeedContext } from './seed.context.js';
import { EXTRA_USERS } from './seed-data.js';
import {
  logger,
  resolveSeedCredentials,
  seedId,
} from './seed.utils.js';

// Slot 1 accounts are created by the user seeder. They prefer the numbered
// variables and fall back to the legacy singular names, so an existing `.env`
// keeps working while new setups can use a single numbered scheme.
const SLOT_1_PARTNER = {
  emailEnv: 'SEED_PARTNER_1_EMAIL',
  passwordEnv: 'SEED_PARTNER_1_PASSWORD',
  legacyEmailEnv: 'SEED_PARTNER_EMAIL',
  legacyPasswordEnv: 'SEED_PARTNER_PASSWORD',
};

const SLOT_1_CUSTOMER = {
  emailEnv: 'SEED_CUSTOMER_1_EMAIL',
  passwordEnv: 'SEED_CUSTOMER_1_PASSWORD',
  legacyEmailEnv: 'SEED_CUSTOMER_EMAIL',
  legacyPasswordEnv: 'SEED_CUSTOMER_PASSWORD',
};

function slot1Credentials(
  env: NodeJS.ProcessEnv,
  slot: typeof SLOT_1_PARTNER | typeof SLOT_1_CUSTOMER,
): { email: string } | null {
  const email =
    env[slot.emailEnv]?.trim() || env[slot.legacyEmailEnv]?.trim();

  return email ? { email } : null;
}

/**
 * Adds the development accounts that the existing user seeder does not create.
 * The role seeder and the user seeder stay untouched: this seeder reuses the
 * accounts they create and only adds the missing partners and customers.
 *
 * Every added account reads its email and password from its own pair of
 * environment variables (`SEED_PARTNER_<n>_*` / `SEED_CUSTOMER_<n>_*`). All
 * variables are validated before anything is written, and passwords are
 * hashed with the same helper the auth flow uses. No credential is hardcoded
 * or logged.
 */
export default class DemoUserSeeder implements Seeder {
  private readonly log = logger('DemoUser');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    // Validate every extra account's credentials before touching the DB.
    const credentialsByKey = resolveSeedCredentials(process.env, EXTRA_USERS);

    const baseAccounts = [
      {
        key: 'admin',
        email: process.env.SEED_ADMIN_EMAIL?.trim(),
        missingMessage:
          'SEED_ADMIN_EMAIL is not set (see .env.example).',
      },
      {
        key: 'partner1',
        email: slot1Credentials(process.env, SLOT_1_PARTNER)?.email,
        missingMessage:
          'SEED_PARTNER_1_EMAIL (or legacy SEED_PARTNER_EMAIL) is not set (see .env.example).',
      },
      {
        key: 'customer1',
        email: slot1Credentials(process.env, SLOT_1_CUSTOMER)?.email,
        missingMessage:
          'SEED_CUSTOMER_1_EMAIL (or legacy SEED_CUSTOMER_EMAIL) is not set (see .env.example).',
      },
    ];

    for (const account of baseAccounts) {
      if (!account.email) {
        throw new Error(`[Seeder] ${account.missingMessage}`);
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

    // Hash each distinct password once. The plaintext stays in memory only
    // and is never included in a log line.
    const hashByPasswordEnv = new Map<string, string>();

    for (const account of EXTRA_USERS) {
      if (!hashByPasswordEnv.has(account.passwordEnv)) {
        const { password } = credentialsByKey.get(account.key) as {
          password: string;
        };
        hashByPasswordEnv.set(account.passwordEnv, await hashPassword(password));
      }
    }

    let created = 0;

    await dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(UserEntity);
      const roleRepo = manager.getRepository(RoleEntity);

      for (const account of EXTRA_USERS) {
        const { email } = credentialsByKey.get(account.key) as {
          email: string;
        };

        const existing = await userRepo.findOne({
          where: { email },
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
          email,
          password_hash: hashByPasswordEnv.get(account.passwordEnv) as string,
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
