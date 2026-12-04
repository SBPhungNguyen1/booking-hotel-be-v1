import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './../src/app.module.js';

describe('Swagger (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers the booking, item, night and payment endpoints', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );

    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/bookings',
        '/api/bookings/my',
        '/api/bookings/{id}',
        '/api/bookings/{id}/cancel',
        '/api/bookings/{bookingId}/items',
        '/api/bookings/{bookingId}/items/{itemId}',
        '/api/bookings/{bookingId}/items/{itemId}/nights',
        '/api/bookings/{bookingId}/payments',
        '/api/payments/{id}',
        '/api/admin/bookings',
        '/api/admin/bookings/{id}',
      ]),
    );
  });
});
