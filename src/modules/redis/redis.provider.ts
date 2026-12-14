import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

// OP1 - Local
// export const RedisProvider: Provider = {
//   provide: 'REDIS_CLIENT',
//   inject: [ConfigService],
//   useFactory: (configService: ConfigService) => {
//     return new Redis({
//       host: configService.getOrThrow<string>('REDIS_HOST'),
//       port: Number(configService.getOrThrow<string>('REDIS_PORT')),
//     });
//   },
// };

// Op2 - Upstash
export const RedisProvider: Provider = {
  provide: 'REDIS_CLIENT',
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const redis = new Redis({
      host: configService.getOrThrow<string>('REDIS_HOST'),
      port: Number(configService.getOrThrow<string>('REDIS_PORT')),
      password: configService.getOrThrow<string>('REDIS_PASSWORD'),
      tls: configService.get<string>('REDIS_TLS') === 'true' ? {} : undefined,
      maxRetriesPerRequest: 3,
    });

    redis.on('connect', () => {
      console.log('[Redis] Connecting...');
    });

    redis.on('ready', () => {
      console.log('[Redis] Connection established');
    });

    redis.on('error', (error) => {
      console.error('[Redis] Connection error:', error.message);
    });

    return redis;
  },
};
