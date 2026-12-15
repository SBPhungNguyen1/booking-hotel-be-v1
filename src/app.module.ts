import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
export const { ObserveModule, ObserveInstrument } = createObserveModule();
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { UsersModule } from './modules/users/users.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { RedisModule } from './modules/redis/redis.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { PartnersModule } from './modules/partners/partners.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { AmenitiesModule } from './modules/amenities/amenities.module.js';
import { HotelsModule } from './modules/hotels/hotels.module.js';
import { HotelImagesModule } from './modules/hotel-images/hotel-images.module.js';
import {
  AcceptLanguageLocaleResolver,
  I18nModule,
  JsonI18nLoader,
} from '@nestjs/i18n';
import { RoomImagesModule } from './modules/room-images/room-images.module.js';
import { RoomsModule } from './modules/rooms/rooms.module.js';
import { RoomInventoriesModule } from './modules/room-inventories/room-inventories.module.js';
import { BookingsModule } from './modules/bookings/bookings.module.js';
import { BookingItemsModule } from './modules/booking-items/booking-items.module.js';
import { BookingItemNightsModule } from './modules/booking-item-nights/booking-item-nights.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { ProfilesModule } from './modules/profiles/profiles.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { CancellationPoliciesModule } from './modules/cancellation-policies/cancellation-policies.module.js';
import { CancellationPolicyRulesModule } from './modules/cancellation-policy-rules/cancellation-policy-rules.module.js';
import { RefundsModule } from './modules/refunds/refunds.module.js';
import { AdminDashboardModule } from './modules/dashboards/admin-dashboard.module.js';
import { PartnerDashboardModule } from './modules/dashboards/partner-dashboard.module.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    // ObserveModule.forRoot({
    //   appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
    //   appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
    //   serviceId: 'booking-hotel',
    // }),
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    // CASE 1 - Local
    // TypeOrmModule.forRootAsync({
    //   useFactory: (configService: ConfigService) => {
    //     const timezone = configService.getOrThrow<string>('TZ');
    //     process.env.TZ = timezone;

    //     return {
    //       type: 'postgres',
    //       host: configService.getOrThrow<string>('DB_HOST'),
    //       port: configService.getOrThrow<number>('DB_PORT'),
    //       username: configService.getOrThrow<string>('DB_USERNAME'),
    //       password: configService.getOrThrow<string>('DB_PASSWORD'),
    //       database: configService.getOrThrow<string>(`DB_DATABASE`),
    //       // entities: [join(__dirname, '**', '*.entity{.ts,.js}')],
    //       autoLoadEntities: true,
    //       synchronize:
    //         configService.getOrThrow<string>('NODE_ENV') === 'development',
    //       extra: {
    //         options: `-c timezone=${timezone}`,
    //       },
    //     };
    //   },
    //   inject: [ConfigService],
    // }),

    // CASE 2 - SUPABASE
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const timezone = configService.getOrThrow<string>('TZ');
        process.env.TZ = timezone;
        return {
          type: 'postgres' as const,
          url: configService.getOrThrow<string>('DATABASE_URL'),
          entities: [join(__dirname, '**', '*.entity{.ts,.js}')],
          synchronize:
            configService.getOrThrow<string>('NODE_ENV') === 'development',
          extra: {
            options: `-c timezone=${timezone}`,
            max: 5,
          },
          ssl: {
            rejectUnauthorized: false,
          },
        };
      },
    }),
    I18nModule.forRoot({
      defaultLocale: 'en',
      supportedLocales: ['en', 'vi'],
      loader: new JsonI18nLoader({
        path: join(import.meta.dirname, 'i18n'),
      }),
      resolvers: [new AcceptLanguageLocaleResolver()],
    }),
    UsersModule,
    RolesModule,
    AuthModule,
    RedisModule,
    PartnersModule,
    CategoriesModule,
    AmenitiesModule,
    HotelsModule,
    HotelImagesModule,
    RoomImagesModule,
    RoomsModule,
    RoomInventoriesModule,
    BookingsModule,
    BookingItemsModule,
    BookingItemNightsModule,
    PaymentsModule,
    ReviewsModule,
    ProfilesModule,
    MediaModule,
    CancellationPoliciesModule,
    CancellationPolicyRulesModule,
    RefundsModule,
    AdminDashboardModule,
    PartnerDashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
