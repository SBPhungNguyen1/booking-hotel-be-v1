import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { I18nValidationPipe } from '@nestjs/i18n';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { TransformInterceptor } from './../src/common/interceptors/transform.interceptor.js';

describe('i18n (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new I18nValidationPipe({ transform: true, whitelist: true }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const getMissingHotel = (language: string) =>
    request(app.getHttpServer())
      .get('/api/hotels/non-existing-slug')
      .set('Accept-Language', language);

  it('returns a Vietnamese business error for vi', async () => {
    const response = await getMissingHotel('vi').expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      message: 'Không tìm thấy khách sạn',
    });
  });

  it('returns an English business error for en', async () => {
    const response = await getMissingHotel('en').expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      message: 'Hotel not found',
    });
  });

  it('falls back to the default locale for unsupported languages', async () => {
    const response = await getMissingHotel('fr').expect(404);

    expect(response.body.message).toBe('Hotel not found');
  });

  it('translates validation messages', async () => {
    const body = { email: 'not-an-email' };

    const vietnamese = await request(app.getHttpServer())
      .post('/api/auth/register')
      .set('Accept-Language', 'vi')
      .send(body)
      .expect(400);

    expect(vietnamese.body.message).toContain(
      'email phải là địa chỉ email hợp lệ',
    );

    const english = await request(app.getHttpServer())
      .post('/api/auth/register')
      .set('Accept-Language', 'en')
      .send(body)
      .expect(400);

    expect(english.body.message).toContain(
      'email must be a valid email address',
    );
  });

  it('translates the success envelope message', async () => {
    const vietnamese = await request(app.getHttpServer())
      .get('/api')
      .set('Accept-Language', 'vi')
      .expect(200);

    expect(vietnamese.body).toMatchObject({
      message: 'Thành công',
      data: 'Hello World!',
    });

    const english = await request(app.getHttpServer())
      .get('/api')
      .set('Accept-Language', 'en')
      .expect(200);

    expect(english.body.message).toBe('Success');
  });
});
