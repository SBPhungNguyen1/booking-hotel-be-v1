import { NestFactory } from '@nestjs/core';
import { I18nValidationPipe } from '@nestjs/i18n';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const configService = app.get<ConfigService>(ConfigService);

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new I18nValidationPipe({
      transform: true,
      whitelist: true,
    }),
  );
  app.useGlobalInterceptors(new TransformInterceptor());

  // CORS
  // app.enableCors({
  //   origin: ['http://localhost:3000'],
  //   methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  //   allowedHeaders: ['Content-Type', 'Authorization'],
  // });
  const corsOrigins = configService
    .getOrThrow<string>('FRONTEND_URL')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  console.log('FRONTEND_URL:', configService.get('FRONTEND_URL'));
  console.log('CORS Origins:', corsOrigins);

  // swagger
  const config = new DocumentBuilder()
    .setTitle('Booking Hotel API')
    .setDescription('API Documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api-docs', app, document);

  const port = configService.get<number>('PORT') ?? 3001;
  const host = configService.get<string>('HOST') ?? `localhost`;

  // await app.listen(port);
  await app.listen(port, '0.0.0.0');

  console.log(`API connect at: http://${host}:${port}/api`);
  console.log(`Swagger: http://${host}:${port}/api-docs`);
}
void bootstrap();
