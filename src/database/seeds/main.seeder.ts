import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import AmenitySeeder from './amenity.seeder.js';
import BookingSeeder from './booking.seeder.js';
import CancellationPolicySeeder from './cancellation-policy.seeder.js';
import DemoUserSeeder from './demo-user.seeder.js';
import HotelSeeder from './hotel.seeder.js';
import InventorySeeder from './inventory.seeder.js';
import PartnerSeeder from './partner.seeder.js';
import PaymentSeeder from './payment.seeder.js';
import ReviewSeeder from './review.seeder.js';
import RoleSeeder from './role.seeder.js';
import RoomTypeSeeder from './room-type.seeder.js';
import { SeedContext } from './seed.context.js';
import { assertSeedEnvironment } from './seed.utils.js';
import UserSeeder from './user.seeder.js';

export default class MainSeeder implements Seeder {
  async run(dataSource: DataSource): Promise<void> {
    assertSeedEnvironment();

    console.log('[Seeder] Starting database seeding...');

    const context = new SeedContext();

    await new RoleSeeder().run(dataSource);
    await new UserSeeder().run(dataSource);
    await new DemoUserSeeder(context).run(dataSource);
    await new PartnerSeeder(context).run(dataSource);
    await new AmenitySeeder(context).run(dataSource);
    await new CancellationPolicySeeder(context).run(dataSource);
    await new HotelSeeder(context).run(dataSource);
    await new RoomTypeSeeder(context).run(dataSource);
    await new InventorySeeder(context).run(dataSource);
    await new BookingSeeder(context).run(dataSource);
    await new PaymentSeeder(context).run(dataSource);
    await new ReviewSeeder(context).run(dataSource);

    console.log('[Seeder] Database seeding completed');
  }
}
