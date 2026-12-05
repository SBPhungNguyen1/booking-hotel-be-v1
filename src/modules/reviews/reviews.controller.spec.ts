import { Test, TestingModule } from '@nestjs/testing';

import type { RequestWithUser } from '../../common/types/request-with-user.type.js';

import { AdminReviewsController } from './admin-reviews.controller.js';
import { PartnerReviewsController } from './partner-reviews.controller.js';
import { PublicHotelReviewsController } from './public-hotel-reviews.controller.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

describe('review controllers', () => {
  const reviewsService = {
    create: vi.fn(),
    findMy: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    findPublicByHotel: vi.fn(),
    getHotelSummary: vi.fn(),
    findPartnerByHotel: vi.fn(),
    findPartnerOne: vi.fn(),
    reply: vi.fn(),
    adminFindAll: vi.fn(),
    adminFindOne: vi.fn(),
    adminRemove: vi.fn(),
  };

  const request = {
    user: { sub: 'user-1', roles: [] },
  } as unknown as RequestWithUser;

  let customerController: ReviewsController;
  let publicController: PublicHotelReviewsController;
  let partnerController: PartnerReviewsController;
  let adminController: AdminReviewsController;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [
        ReviewsController,
        PublicHotelReviewsController,
        PartnerReviewsController,
        AdminReviewsController,
      ],
      providers: [{ provide: ReviewsService, useValue: reviewsService }],
    }).compile();

    customerController = module.get(ReviewsController);
    publicController = module.get(PublicHotelReviewsController);
    partnerController = module.get(PartnerReviewsController);
    adminController = module.get(AdminReviewsController);
  });

  it('passes the authenticated user to customer operations', () => {
    const dto = { booking_id: 'booking-1', rating: 5 };

    void customerController.create(dto, request);
    void customerController.findMy({ page: 1, limit: 10 } as never, request);
    void customerController.findOne('review-1', request);
    void customerController.update('review-1', { rating: 4 }, request);
    void customerController.remove('review-1', request);

    expect(reviewsService.create).toHaveBeenCalledWith(dto, request.user);
    expect(reviewsService.findMy).toHaveBeenCalledWith(
      { page: 1, limit: 10 },
      request.user,
    );
    expect(reviewsService.findOne).toHaveBeenCalledWith(
      'review-1',
      request.user,
    );
    expect(reviewsService.update).toHaveBeenCalledWith(
      'review-1',
      { rating: 4 },
      request.user,
    );
    expect(reviewsService.remove).toHaveBeenCalledWith(
      'review-1',
      request.user,
    );
  });

  it('exposes public hotel review listing and summary', () => {
    void publicController.findAll('hotel-1', { page: 1, limit: 10 } as never);
    void publicController.getSummary('hotel-1');

    expect(reviewsService.findPublicByHotel).toHaveBeenCalledWith('hotel-1', {
      page: 1,
      limit: 10,
    });
    expect(reviewsService.getHotelSummary).toHaveBeenCalledWith('hotel-1');
  });

  it('scopes partner operations to the authenticated partner', () => {
    void partnerController.findByHotel(
      'hotel-1',
      { page: 1, limit: 10 } as never,
      request,
    );
    void partnerController.findOne('review-1', request);
    void partnerController.reply(
      'review-1',
      { partner_reply: 'Thanks' },
      request,
    );

    expect(reviewsService.findPartnerByHotel).toHaveBeenCalledWith(
      'hotel-1',
      { page: 1, limit: 10 },
      request.user,
    );
    expect(reviewsService.findPartnerOne).toHaveBeenCalledWith(
      'review-1',
      request.user,
    );
    expect(reviewsService.reply).toHaveBeenCalledWith(
      'review-1',
      { partner_reply: 'Thanks' },
      request.user,
    );
  });

  it('passes the authenticated admin to moderation operations', () => {
    void adminController.findAll({ page: 1, limit: 10 } as never, request);
    void adminController.findOne('review-1', request);
    void adminController.remove('review-1', request);

    expect(reviewsService.adminFindAll).toHaveBeenCalledWith(
      { page: 1, limit: 10 },
      request.user,
    );
    expect(reviewsService.adminFindOne).toHaveBeenCalledWith(
      'review-1',
      request.user,
    );
    expect(reviewsService.adminRemove).toHaveBeenCalledWith(
      'review-1',
      request.user,
    );
  });
});
