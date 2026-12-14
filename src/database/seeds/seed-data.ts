import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import {
  EXPANDED_HOTELS,
  EXPANDED_ROOM_TYPES,
} from './seed-data-expanded.js';
import { dayOffset, isWeekend, stayNights } from './seed.utils.js';

// -----------------------------------------------------------------------------
// Accounts
// -----------------------------------------------------------------------------

// The role and user seeders already create the admin, one partner and one
// customer. Only the accounts those seeders do not create are listed here.
// Login credentials are never stored in this file: each entry names the
// environment variables the demo account is read from (see `.env.example`).
export interface ExtraUserSeed {
  key: string;
  emailEnv: string;
  passwordEnv: string;
  full_name: string;
  phone: string;
  role: 'PARTNER' | 'CUSTOMER';
  partner?: {
    business_name: string;
    business_phone: string;
    business_email: string;
    tax_code: string;
  };
}

function partnerAccount(
  slot: number,
  full_name: string,
  phone: string,
  partner: ExtraUserSeed['partner'],
): ExtraUserSeed {
  return {
    key: `partner${slot}`,
    emailEnv: `SEED_PARTNER_${slot}_EMAIL`,
    passwordEnv: `SEED_PARTNER_${slot}_PASSWORD`,
    full_name,
    phone,
    role: 'PARTNER',
    partner,
  };
}

function customerAccount(
  slot: number,
  full_name: string,
  phone: string,
): ExtraUserSeed {
  return {
    key: `customer${slot}`,
    emailEnv: `SEED_CUSTOMER_${slot}_EMAIL`,
    passwordEnv: `SEED_CUSTOMER_${slot}_PASSWORD`,
    full_name,
    phone,
    role: 'CUSTOMER',
  };
}

export const EXTRA_USERS: ExtraUserSeed[] = [
  partnerAccount(2, 'Vu Thi Mai', '0900000012', {
    business_name: 'An Nam Hospitality Group',
    business_phone: '02435551212',
    business_email: 'contact@annamhospitality.vn',
    tax_code: '0101234567',
  }),
  partnerAccount(3, 'Do Van Long', '0900000013', {
    business_name: 'Bien Xanh Hotels JSC',
    business_phone: '02363555888',
    business_email: 'hello@bienxanhhotels.vn',
    tax_code: '0312345678',
  }),
  partnerAccount(4, 'Hoang Minh Duc', '0900000014', {
    business_name: 'Mekong Bay Resorts Ltd',
    business_phone: '02923876543',
    business_email: 'stay@mekongbayresorts.vn',
    tax_code: '1801234567',
  }),
  partnerAccount(5, 'Nguyen Thanh Tam', '0900000015', {
    business_name: 'Tam Giang Hospitality Co., Ltd',
    business_phone: '02406667788',
    business_email: 'hello@tamgianghospitality.vn',
    tax_code: '0201234567',
  }),
  customerAccount(2, 'Tran Minh Anh', '0912345602'),
  customerAccount(3, 'Le Quoc Bao', '0912345603'),
  customerAccount(4, 'Pham Thu Ha', '0912345604'),
  customerAccount(5, 'Nguyen Duc Huy', '0912345605'),
  customerAccount(6, 'Bui Khanh Linh', '0912345606'),
  customerAccount(7, 'Dang Tuan Anh', '0912345607'),
  customerAccount(8, 'Vo Thi Ngoc', '0912345608'),
  customerAccount(9, 'Ngo Gia Huy', '0912345609'),
  customerAccount(10, 'Duong My Duyen', '0912345610'),
];

// Business details for every partner profile. partner1 is the account created
// by the existing user seeder, which has no partner profile yet.
export interface PartnerProfileSeed {
  key: string;
  userKey: string;
  business_name: string;
  business_phone: string;
  business_email: string;
  tax_code: string;
}

export const PARTNER_PROFILES: PartnerProfileSeed[] = [
  {
    key: 'partner1',
    userKey: 'partner1',
    business_name: 'Sunrise Hospitality Co., Ltd',
    business_phone: '02438261234',
    business_email: 'partner@bookinghotel.com',
    tax_code: '0109999888',
  },
  {
    key: 'partner2',
    userKey: 'partner2',
    business_name: 'An Nam Hospitality Group',
    business_phone: '02435551212',
    business_email: 'contact@annamhospitality.vn',
    tax_code: '0101234567',
  },
  {
    key: 'partner3',
    userKey: 'partner3',
    business_name: 'Bien Xanh Hotels JSC',
    business_phone: '02363555888',
    business_email: 'hello@bienxanhhotels.vn',
    tax_code: '0312345678',
  },
  {
    key: 'partner4',
    userKey: 'partner4',
    business_name: 'Mekong Bay Resorts Ltd',
    business_phone: '02923876543',
    business_email: 'stay@mekongbayresorts.vn',
    tax_code: '1801234567',
  },
  {
    key: 'partner5',
    userKey: 'partner5',
    business_name: 'Tam Giang Hospitality Co., Ltd',
    business_phone: '02406667788',
    business_email: 'hello@tamgianghospitality.vn',
    tax_code: '0201234567',
  },
];

// -----------------------------------------------------------------------------
// Amenity catalog
// -----------------------------------------------------------------------------

export interface AmenityCategorySeed {
  key: string;
  name_en: string;
  name_vi: string;
  slug: string;
  icon: string;
  display_order: number;
}

export const AMENITY_CATEGORIES: AmenityCategorySeed[] = [
  {
    key: 'internet-entertainment',
    name_en: 'Internet & Entertainment',
    name_vi: 'Internet & Giải trí',
    slug: 'internet-entertainment',
    icon: 'wifi',
    display_order: 1,
  },
  {
    key: 'facilities',
    name_en: 'Facilities & Comfort',
    name_vi: 'Tiện nghi & Cơ sở vật chất',
    slug: 'facilities',
    icon: 'building',
    display_order: 2,
  },
  {
    key: 'dining',
    name_en: 'Dining & Bar',
    name_vi: 'Ăn uống & Quầy bar',
    slug: 'dining',
    icon: 'utensils',
    display_order: 3,
  },
  {
    key: 'services',
    name_en: 'Guest Services',
    name_vi: 'Dịch vụ khách hàng',
    slug: 'services',
    icon: 'concierge-bell',
    display_order: 4,
  },
  {
    key: 'wellness',
    name_en: 'Wellness & Leisure',
    name_vi: 'Sức khỏe & Giải trí',
    slug: 'wellness',
    icon: 'spa',
    display_order: 5,
  },
];

export interface AmenitySeed {
  key: string;
  categoryKey: string;
  name_en: string;
  name_vi: string;
  slug: string;
  icon: string;
}

export const AMENITIES: AmenitySeed[] = [
  {
    key: 'wifi',
    categoryKey: 'internet-entertainment',
    name_en: 'Free Wi-Fi',
    name_vi: 'Wi-Fi miễn phí',
    slug: 'wifi',
    icon: 'wifi',
  },
  {
    key: 'swimming-pool',
    categoryKey: 'facilities',
    name_en: 'Swimming pool',
    name_vi: 'Hồ bơi',
    slug: 'swimming-pool',
    icon: 'swimmer',
  },
  {
    key: 'fitness-center',
    categoryKey: 'facilities',
    name_en: 'Fitness center',
    name_vi: 'Phòng tập thể hình',
    slug: 'fitness-center',
    icon: 'dumbbell',
  },
  {
    key: 'parking',
    categoryKey: 'facilities',
    name_en: 'Free parking',
    name_vi: 'Bãi đỗ xe miễn phí',
    slug: 'parking',
    icon: 'parking',
  },
  {
    key: 'elevator',
    categoryKey: 'facilities',
    name_en: 'Elevator',
    name_vi: 'Thang máy',
    slug: 'elevator',
    icon: 'elevator',
  },
  {
    key: 'air-conditioning',
    categoryKey: 'facilities',
    name_en: 'Air conditioning',
    name_vi: 'Điều hòa',
    slug: 'air-conditioning',
    icon: 'snowflake',
  },
  {
    key: 'garden',
    categoryKey: 'facilities',
    name_en: 'Garden',
    name_vi: 'Khu vườn',
    slug: 'garden',
    icon: 'trees',
  },
  {
    key: 'terrace',
    categoryKey: 'facilities',
    name_en: 'Terrace',
    name_vi: 'Sân thượng',
    slug: 'terrace',
    icon: 'sun',
  },
  {
    key: 'restaurant',
    categoryKey: 'dining',
    name_en: 'Restaurant',
    name_vi: 'Nhà hàng',
    slug: 'restaurant',
    icon: 'utensils',
  },
  {
    key: 'bar',
    categoryKey: 'dining',
    name_en: 'Bar',
    name_vi: 'Quầy bar',
    slug: 'bar',
    icon: 'wine-glass',
  },
  {
    key: 'breakfast-buffet',
    categoryKey: 'dining',
    name_en: 'Breakfast buffet',
    name_vi: 'Buffet sáng',
    slug: 'breakfast-buffet',
    icon: 'coffee',
  },
  {
    key: 'room-service',
    categoryKey: 'dining',
    name_en: 'Room service',
    name_vi: 'Phục vụ tại phòng',
    slug: 'room-service',
    icon: 'bell-concierge',
  },
  {
    key: 'airport-shuttle',
    categoryKey: 'services',
    name_en: 'Airport shuttle',
    name_vi: 'Xe đưa đón sân bay',
    slug: 'airport-shuttle',
    icon: 'plane',
  },
  {
    key: 'laundry-service',
    categoryKey: 'services',
    name_en: 'Laundry service',
    name_vi: 'Dịch vụ giặt ủi',
    slug: 'laundry-service',
    icon: 'shirt',
  },
  {
    key: '24-hour-front-desk',
    categoryKey: 'services',
    name_en: '24-hour front desk',
    name_vi: 'Lễ tân 24/7',
    slug: '24-hour-front-desk',
    icon: 'clock',
  },
  {
    key: 'luggage-storage',
    categoryKey: 'services',
    name_en: 'Luggage storage',
    name_vi: 'Gửi hành lý',
    slug: 'luggage-storage',
    icon: 'suitcase',
  },
  {
    key: 'business-center',
    categoryKey: 'services',
    name_en: 'Business center',
    name_vi: 'Trung tâm hội nghị',
    slug: 'business-center',
    icon: 'briefcase',
  },
  {
    key: 'spa',
    categoryKey: 'wellness',
    name_en: 'Spa',
    name_vi: 'Spa',
    slug: 'spa',
    icon: 'spa',
  },
  {
    key: 'sauna',
    categoryKey: 'wellness',
    name_en: 'Sauna',
    name_vi: 'Phòng xông hơi',
    slug: 'sauna',
    icon: 'hot-tub',
  },
  {
    key: 'massage',
    categoryKey: 'wellness',
    name_en: 'Massage service',
    name_vi: 'Dịch vụ massage',
    slug: 'massage',
    icon: 'hand-sparkles',
  },
  {
    key: 'beach-access',
    categoryKey: 'wellness',
    name_en: 'Beach access',
    name_vi: 'Truy cập bãi biển',
    slug: 'beach-access',
    icon: 'umbrella-beach',
  },
  {
    key: 'children-play-area',
    categoryKey: 'wellness',
    name_en: "Children's play area",
    name_vi: 'Khu vui chơi trẻ em',
    slug: 'children-play-area',
    icon: 'children',
  },
  {
    key: 'conference-room',
    categoryKey: 'services',
    name_en: 'Conference room',
    name_vi: 'Phòng hội nghị',
    slug: 'conference-room',
    icon: 'people-group',
  },
  {
    key: 'rooftop-lounge',
    categoryKey: 'dining',
    name_en: 'Rooftop lounge',
    name_vi: 'Sân thượng thư giãn',
    slug: 'rooftop-lounge',
    icon: 'martini-glass',
  },
];

// -----------------------------------------------------------------------------
// Hotels
// -----------------------------------------------------------------------------

export interface HotelSeed {
  key: string;
  partnerKey: string;
  name: string;
  slug: string;
  description: string;
  hotel_type: string;
  star_rating: number;
  address: string;
  ward: string;
  district: string;
  city: string;
  country: string;
  latitude: string;
  longitude: string;
  check_in_time: string;
  check_out_time: string;
  status: HotelStatus;
  rejection_reason?: string;
  amenityKeys: string[];
}

const BASE_HOTELS: HotelSeed[] = [
  {
    key: 'h1',
    partnerKey: 'partner1',
    name: 'Hanoi Pearl Boutique Hotel',
    slug: 'hanoi-pearl-boutique-hotel',
    description:
      'Boutique hotel in the old quarter of Hanoi, steps from Hoan Kiem Lake. ' +
      'Rooms combine colonial details with modern comfort, and the rooftop bar ' +
      'overlooks the street markets.',
    hotel_type: 'HOTEL',
    star_rating: 4,
    address: '38 Hang Dao Street',
    ward: 'Hang Dao Ward',
    district: 'Hoan Kiem District',
    city: 'Ha Noi',
    country: 'Viet Nam',
    latitude: '21.0312900',
    longitude: '105.8521500',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'restaurant',
      'bar',
      'breakfast-buffet',
      '24-hour-front-desk',
      'laundry-service',
      'air-conditioning',
      'elevator',
      'luggage-storage',
    ],
  },
  {
    key: 'h2',
    partnerKey: 'partner1',
    name: 'West Lake Serenity Resort',
    slug: 'west-lake-serenity-resort',
    description:
      'Quiet resort on the shore of West Lake with a garden pool, lakeside ' +
      'restaurant and a spa. A short taxi ride from the city centre, away from ' +
      'the traffic.',
    hotel_type: 'RESORT',
    star_rating: 5,
    address: '12 Nguyen Dinh Thi Street, Tay Ho',
    ward: 'Thuy Khue Ward',
    district: 'Tay Ho District',
    city: 'Ha Noi',
    country: 'Viet Nam',
    latitude: '21.0681200',
    longitude: '105.8234900',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'swimming-pool',
      'spa',
      'sauna',
      'restaurant',
      'bar',
      'breakfast-buffet',
      'parking',
      'garden',
      'airport-shuttle',
      'air-conditioning',
    ],
  },
  {
    key: 'h3',
    partnerKey: 'partner1',
    name: 'Da Nang Ocean View Hotel',
    slug: 'da-nang-ocean-view-hotel',
    description:
      'Modern hotel across the road from My Khe beach. Every room has a ' +
      'balcony, and the beach is two minutes away on foot.',
    hotel_type: 'HOTEL',
    star_rating: 4,
    address: '256 Vo Nguyen Giap Street',
    ward: 'Phuoc My Ward',
    district: 'Son Tra District',
    city: 'Da Nang',
    country: 'Viet Nam',
    latitude: '16.0643200',
    longitude: '108.2458100',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'swimming-pool',
      'fitness-center',
      'restaurant',
      'bar',
      'breakfast-buffet',
      '24-hour-front-desk',
      'airport-shuttle',
      'terrace',
      'elevator',
      'air-conditioning',
    ],
  },
  {
    key: 'h4',
    partnerKey: 'partner2',
    name: 'Saigon Central Hotel',
    slug: 'saigon-central-hotel',
    description:
      'Comfortable hotel in District 1, five minutes from Ben Thanh market. ' +
      'Good choice for business trips and short city stays.',
    hotel_type: 'HOTEL',
    star_rating: 3,
    address: '145 Le Thanh Ton Street',
    ward: 'Ben Thanh Ward',
    district: 'District 1',
    city: 'Ho Chi Minh City',
    country: 'Viet Nam',
    latitude: '10.7743200',
    longitude: '106.6983100',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'restaurant',
      'breakfast-buffet',
      '24-hour-front-desk',
      'business-center',
      'laundry-service',
      'elevator',
      'air-conditioning',
      'room-service',
    ],
  },
  {
    key: 'h5',
    partnerKey: 'partner2',
    name: 'Dalat Pine Hill Resort',
    slug: 'dalat-pine-hill-resort',
    description:
      'Resort on a pine hill above Xuan Huong lake. Cool air, wood cabins and ' +
      'a fireplace in every suite.',
    hotel_type: 'RESORT',
    star_rating: 4,
    address: '7 Tran Quang Dieu Street',
    ward: 'Ward 9',
    district: 'Da Lat City',
    city: 'Lam Dong',
    country: 'Viet Nam',
    latitude: '11.9412700',
    longitude: '108.4415300',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'restaurant',
      'bar',
      'breakfast-buffet',
      'garden',
      'parking',
      'spa',
      'massage',
      'airport-shuttle',
      'air-conditioning',
    ],
  },
  {
    key: 'h6',
    partnerKey: 'partner2',
    name: 'Nha Trang Coral Bay Hotel',
    slug: 'nha-trang-coral-bay-hotel',
    description:
      'Beachfront hotel with a large pool, a dive centre and a seafood ' +
      'restaurant. Family suites face the bay.',
    hotel_type: 'HOTEL',
    star_rating: 5,
    address: '18 Tran Phu Boulevard',
    ward: 'Loc Tho Ward',
    district: 'Nha Trang City',
    city: 'Khanh Hoa',
    country: 'Viet Nam',
    latitude: '12.2421800',
    longitude: '109.1965400',
    check_in_time: '15:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'swimming-pool',
      'fitness-center',
      'spa',
      'restaurant',
      'bar',
      'breakfast-buffet',
      'room-service',
      '24-hour-front-desk',
      'terrace',
      'air-conditioning',
    ],
  },
  {
    key: 'h7',
    partnerKey: 'partner3',
    name: 'Hoi An Lantern Riverside Villa',
    slug: 'hoi-an-lantern-riverside-villa',
    description:
      'Small villa on the Thu Bon river, ten minutes on foot from the ancient ' +
      'town. Bicycles are free for guests.',
    hotel_type: 'VILLA',
    star_rating: 4,
    address: '52 Nguyen Duy Hieu Street',
    ward: 'Cam Pho Ward',
    district: 'Hoi An City',
    city: 'Quang Nam',
    country: 'Viet Nam',
    latitude: '15.8803600',
    longitude: '108.3275400',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'swimming-pool',
      'garden',
      'breakfast-buffet',
      'restaurant',
      'laundry-service',
      'parking',
      'air-conditioning',
    ],
  },
  {
    key: 'h8',
    partnerKey: 'partner3',
    name: 'Phu Quoc Sunset Beach Resort',
    slug: 'phu-quoc-sunset-beach-resort',
    description:
      'Beach resort on the west coast of the island, built for sunsets. ' +
      'Bungalows open directly onto the sand.',
    hotel_type: 'RESORT',
    star_rating: 5,
    address: 'Bai Truong Beach, Duong To',
    ward: 'Duong To Ward',
    district: 'Phu Quoc City',
    city: 'Kien Giang',
    country: 'Viet Nam',
    latitude: '10.1745100',
    longitude: '103.9632100',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.APPROVED,
    amenityKeys: [
      'wifi',
      'swimming-pool',
      'spa',
      'massage',
      'restaurant',
      'bar',
      'breakfast-buffet',
      'airport-shuttle',
      'terrace',
      'garden',
      'air-conditioning',
    ],
  },
  {
    key: 'h9',
    partnerKey: 'partner1',
    name: 'Hue Imperial Garden Hotel',
    slug: 'hue-imperial-garden-hotel',
    description:
      'New hotel near the Imperial Citadel, waiting for approval. Garden ' +
      'courtyard and local breakfast menu.',
    hotel_type: 'HOTEL',
    star_rating: 3,
    address: '21 Le Loi Street',
    ward: 'Phu Hoi Ward',
    district: 'Hue City',
    city: 'Thua Thien Hue',
    country: 'Viet Nam',
    latitude: '16.4637100',
    longitude: '107.5908200',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.PENDING_APPROVAL,
    amenityKeys: ['wifi', 'garden', 'breakfast-buffet', 'parking', 'air-conditioning'],
  },
  {
    key: 'h10',
    partnerKey: 'partner2',
    name: 'Ha Long Bay Cruise Terminal Hotel',
    slug: 'ha-long-bay-cruise-terminal-hotel',
    description:
      'Draft listing for a hotel next to the cruise terminal in Bai Chay.',
    hotel_type: 'HOTEL',
    star_rating: 4,
    address: '9 Ha Long Road',
    ward: 'Bai Chay Ward',
    district: 'Ha Long City',
    city: 'Quang Ninh',
    country: 'Viet Nam',
    latitude: '20.9561200',
    longitude: '107.0453100',
    check_in_time: '14:00:00',
    check_out_time: '12:00:00',
    status: HotelStatus.DRAFT,
    amenityKeys: ['wifi', 'parking', 'air-conditioning'],
  },
];

// The full demo catalog: the original hotels above plus the expanded set in
// `seed-data-expanded.ts` (20 more hotels, 6 owned by each of the 5 partners).
export const HOTELS: HotelSeed[] = [...BASE_HOTELS, ...EXPANDED_HOTELS];

// -----------------------------------------------------------------------------
// Room types
// -----------------------------------------------------------------------------

export interface RoomTypeSeed {
  key: string;
  hotelKey: string;
  name: string;
  description: string;
  maxAdults: number;
  maxChildren: number;
  bedType: string;
  roomSize: number;
  totalRooms: number;
  basePrice: number;
  isActive: boolean;
}

const BASE_ROOM_TYPES: RoomTypeSeed[] = [
  {
    key: 'h1-standard-double',
    hotelKey: 'h1',
    name: 'Standard Double Room',
    description:
      'Double room with a city view, 24 square metres, rain shower and work desk.',
    maxAdults: 2,
    maxChildren: 0,
    bedType: '1 double bed',
    roomSize: 24,
    totalRooms: 6,
    basePrice: 750000,
    isActive: true,
  },
  {
    key: 'h1-deluxe-city',
    hotelKey: 'h1',
    name: 'Deluxe City View',
    description:
      'Larger room on a high floor with a balcony over Hang Dao street.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 32,
    totalRooms: 4,
    basePrice: 1100000,
    isActive: true,
  },
  {
    key: 'h1-executive-suite',
    hotelKey: 'h1',
    name: 'Executive Suite',
    description:
      'Corner suite with a separate living room, bathtub and lake view.',
    maxAdults: 3,
    maxChildren: 1,
    bedType: '1 king bed + sofa bed',
    roomSize: 55,
    totalRooms: 2,
    basePrice: 2200000,
    isActive: true,
  },
  {
    key: 'h2-garden-view',
    hotelKey: 'h2',
    name: 'Garden View Room',
    description: 'Ground floor room that opens onto the tropical garden.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 queen bed',
    roomSize: 35,
    totalRooms: 5,
    basePrice: 900000,
    isActive: true,
  },
  {
    key: 'h2-lake-deluxe',
    hotelKey: 'h2',
    name: 'Lake View Deluxe',
    description: 'Deluxe room with a private balcony facing West Lake.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 42,
    totalRooms: 4,
    basePrice: 1400000,
    isActive: true,
  },
  {
    key: 'h2-family-villa',
    hotelKey: 'h2',
    name: 'Family Villa',
    description:
      'Two bedroom villa with a kitchenette, private pool access and garden.',
    maxAdults: 4,
    maxChildren: 2,
    bedType: '2 king beds',
    roomSize: 90,
    totalRooms: 2,
    basePrice: 2600000,
    isActive: true,
  },
  {
    key: 'h3-superior-ocean',
    hotelKey: 'h3',
    name: 'Superior Ocean Room',
    description: 'Bright room with a sea-facing window and a walk-in shower.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '2 twin beds',
    roomSize: 28,
    totalRooms: 6,
    basePrice: 800000,
    isActive: true,
  },
  {
    key: 'h3-deluxe-balcony',
    hotelKey: 'h3',
    name: 'Deluxe Balcony',
    description: 'Deluxe room with a furnished balcony above My Khe beach.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 36,
    totalRooms: 4,
    basePrice: 1250000,
    isActive: true,
  },
  {
    key: 'h3-ocean-suite',
    hotelKey: 'h3',
    name: 'Ocean Suite',
    description: 'Top floor suite with a bathtub, living area and sea view.',
    maxAdults: 3,
    maxChildren: 2,
    bedType: '1 king bed + 1 sofa bed',
    roomSize: 62,
    totalRooms: 2,
    basePrice: 2400000,
    isActive: true,
  },
  {
    key: 'h4-standard-twin',
    hotelKey: 'h4',
    name: 'Standard Twin Room',
    description: 'Compact twin room with air conditioning and a work desk.',
    maxAdults: 2,
    maxChildren: 0,
    bedType: '2 twin beds',
    roomSize: 22,
    totalRooms: 8,
    basePrice: 650000,
    isActive: true,
  },
  {
    key: 'h4-superior-double',
    hotelKey: 'h4',
    name: 'Superior Double Room',
    description: 'Double room on a quiet side of the building.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 double bed',
    roomSize: 26,
    totalRooms: 6,
    basePrice: 850000,
    isActive: true,
  },
  {
    key: 'h4-family-room',
    hotelKey: 'h4',
    name: 'Family Room',
    description: 'Family room with two connecting bedrooms and a small sofa.',
    maxAdults: 3,
    maxChildren: 2,
    bedType: '1 double bed + 2 single beds',
    roomSize: 40,
    totalRooms: 3,
    basePrice: 1200000,
    isActive: true,
  },
  {
    key: 'h5-pine-standard',
    hotelKey: 'h5',
    name: 'Pine Standard Room',
    description: 'Simple room with pine floors and garden access.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 queen bed',
    roomSize: 26,
    totalRooms: 6,
    basePrice: 700000,
    isActive: true,
  },
  {
    key: 'h5-pine-deluxe',
    hotelKey: 'h5',
    name: 'Pine Deluxe Room',
    description: 'Deluxe room with a fireplace and a balcony over the valley.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 34,
    totalRooms: 4,
    basePrice: 1050000,
    isActive: true,
  },
  {
    key: 'h5-mountain-suite',
    hotelKey: 'h5',
    name: 'Mountain Suite',
    description: 'Suite with a living room, fireplace and mountain view.',
    maxAdults: 4,
    maxChildren: 2,
    bedType: '2 king beds',
    roomSize: 70,
    totalRooms: 2,
    basePrice: 1900000,
    isActive: true,
  },
  {
    key: 'h6-coral-superior',
    hotelKey: 'h6',
    name: 'Coral Superior Room',
    description: 'Sea-facing room with a balcony on a lower floor.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 30,
    totalRooms: 6,
    basePrice: 950000,
    isActive: true,
  },
  {
    key: 'h6-coral-deluxe',
    hotelKey: 'h6',
    name: 'Coral Deluxe Room',
    description: 'Deluxe room with a large balcony and bay view.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 38,
    totalRooms: 4,
    basePrice: 1500000,
    isActive: true,
  },
  {
    key: 'h6-family-ocean-suite',
    hotelKey: 'h6',
    name: 'Family Ocean Suite',
    description: 'Two bedroom suite facing the bay, breakfast included.',
    maxAdults: 4,
    maxChildren: 2,
    bedType: '1 king bed + 2 single beds',
    roomSize: 75,
    totalRooms: 2,
    basePrice: 2900000,
    isActive: true,
  },
  {
    key: 'h7-garden-standard',
    hotelKey: 'h7',
    name: 'Garden Standard Room',
    description: 'Small room opening onto the courtyard, free bicycles.',
    maxAdults: 2,
    maxChildren: 0,
    bedType: '1 queen bed',
    roomSize: 24,
    totalRooms: 7,
    basePrice: 620000,
    isActive: true,
  },
  {
    key: 'h7-river-deluxe',
    hotelKey: 'h7',
    name: 'River View Deluxe',
    description: 'Deluxe room with a balcony over the Thu Bon river.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 32,
    totalRooms: 5,
    basePrice: 980000,
    isActive: true,
  },
  {
    key: 'h7-family-villa',
    hotelKey: 'h7',
    name: 'Family Villa',
    description: 'Private two bedroom villa with a small garden and kitchen.',
    maxAdults: 4,
    maxChildren: 2,
    bedType: '2 queen beds',
    roomSize: 68,
    totalRooms: 3,
    basePrice: 1700000,
    isActive: true,
  },
  {
    key: 'h8-beach-bungalow',
    hotelKey: 'h8',
    name: 'Beach Bungalow',
    description: 'Bungalow on the sand with an outdoor shower and sun beds.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 40,
    totalRooms: 5,
    basePrice: 1600000,
    isActive: true,
  },
  {
    key: 'h8-sunset-suite',
    hotelKey: 'h8',
    name: 'Sunset Suite',
    description: 'Suite with a terrace facing the sunset and a bathtub.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 55,
    totalRooms: 3,
    basePrice: 2500000,
    isActive: true,
  },
  {
    key: 'h8-family-beach-villa',
    hotelKey: 'h8',
    name: 'Family Beach Villa',
    description: 'Two bedroom villa with a private pool and beach access.',
    maxAdults: 4,
    maxChildren: 2,
    bedType: '2 king beds',
    roomSize: 95,
    totalRooms: 2,
    basePrice: 3200000,
    isActive: true,
  },
  {
    key: 'h9-superior',
    hotelKey: 'h9',
    name: 'Superior Room',
    description: 'Room with garden view, waiting for the first guests.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 double bed',
    roomSize: 26,
    totalRooms: 4,
    basePrice: 700000,
    isActive: true,
  },
  {
    key: 'h9-deluxe',
    hotelKey: 'h9',
    name: 'Deluxe Room',
    description: 'Deluxe room with a balcony over the garden.',
    maxAdults: 2,
    maxChildren: 1,
    bedType: '1 king bed',
    roomSize: 32,
    totalRooms: 3,
    basePrice: 1100000,
    isActive: true,
  },
  {
    key: 'h10-standard',
    hotelKey: 'h10',
    name: 'Standard Room',
    description: 'Draft room type for the future cruise terminal hotel.',
    maxAdults: 2,
    maxChildren: 0,
    bedType: '2 twin beds',
    roomSize: 24,
    totalRooms: 5,
    basePrice: 600000,
    isActive: true,
  },
];

export const ROOM_TYPES: RoomTypeSeed[] = [
  ...BASE_ROOM_TYPES,
  ...EXPANDED_ROOM_TYPES,
];

export const ROOM_TYPE_BY_KEY = new Map(
  ROOM_TYPES.map((room) => [room.key, room]),
);

export function roomType(key: string): RoomTypeSeed {
  const room = ROOM_TYPE_BY_KEY.get(key);

  if (!room) {
    throw new Error(`[Seeder] Unknown room type "${key}"`);
  }

  return room;
}

// -----------------------------------------------------------------------------
// Inventory
// -----------------------------------------------------------------------------

// Inventory is generated for every approved room type so availability checks,
// quotes and bookings always find a row. Past dates are included for the
// completed stays and the dashboard history.
export const INVENTORY_START_OFFSET = -150;
export const INVENTORY_END_OFFSET = 120;

// Weekends cost 20% more; the amount is rounded to the nearest 10,000 VND so
// the nightly prices stay readable in the UI.
export function inventoryPrice(roomKey: string, date: string): number {
  const room = roomType(roomKey);
  const amount = isWeekend(date)
    ? Math.round((room.basePrice * 12) / 10)
    : room.basePrice;

  return Math.round(amount / 10000) * 10000;
}

// Dates a room type does not sell, used to test the "no availability" path.
export const CLOSED_DATES: Record<string, number[]> = {
  'h8-beach-bungalow': [62, 63, 64],
  'h4-family-room': [-25, -24],
};

// Dates with a reduced room count, used to test the "limited availability"
// path. No seeded active booking uses these dates.
export const LIMITED_DATES: Record<string, { offsets: number[]; total: number }> =
  {
    'h6-coral-deluxe': { offsets: [70, 71, 72], total: 1 },
    'h2-lake-deluxe': { offsets: [55, 56], total: 1 },
  };

// -----------------------------------------------------------------------------
// Bookings
// -----------------------------------------------------------------------------

export type PaymentSeed =
  | { method: 'CASH'; status: 'PENDING' }
  | { method: 'CASH'; status: 'SUCCESS' }
  | { method: 'STRIPE'; status: 'SUCCESS' }
  | { method: 'STRIPE'; status: 'FAILED' }
  | { method: 'STRIPE'; status: 'REFUNDED' };

export interface BookingRoomSeed {
  roomKey: string;
  quantity: number;
  adults: number;
  children: number;
}

export interface BookingSeed {
  key: string;
  customerKey: string;
  hotelKey: string;
  rooms: BookingRoomSeed[];
  checkInOffset: number;
  checkOutOffset: number;
  status: BookingStatus;
  // How many days before check-in the booking was created.
  createdDaysBeforeCheckIn: number;
  payment?: PaymentSeed;
  cancelReason?: string;
  cancelDaysBeforeCheckIn?: number;
  specialRequests?: string;
}

export const BOOKINGS: BookingSeed[] = [
  // ---- COMPLETED stays (checked out in the past) ----
  {
    key: 'b01',
    customerKey: 'customer1',
    hotelKey: 'h1',
    rooms: [
      { roomKey: 'h1-standard-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -60,
    checkOutOffset: -58,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 20,
    payment: { method: 'CASH', status: 'SUCCESS' },
    specialRequests: 'High floor if possible.',
  },
  {
    key: 'b02',
    customerKey: 'customer1',
    hotelKey: 'h1',
    rooms: [
      { roomKey: 'h1-deluxe-city', quantity: 1, adults: 2, children: 1 },
    ],
    checkInOffset: -45,
    checkOutOffset: -42,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 30,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b03',
    customerKey: 'customer1',
    hotelKey: 'h2',
    rooms: [{ roomKey: 'h2-garden-view', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: -30,
    checkOutOffset: -29,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 9,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b04',
    customerKey: 'customer2',
    hotelKey: 'h2',
    rooms: [{ roomKey: 'h2-lake-deluxe', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: -75,
    checkOutOffset: -73,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 25,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },
  {
    key: 'b05',
    customerKey: 'customer2',
    hotelKey: 'h3',
    rooms: [
      { roomKey: 'h3-superior-ocean', quantity: 2, adults: 4, children: 0 },
    ],
    checkInOffset: -20,
    checkOutOffset: -16,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 40,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
    specialRequests: 'Two rooms next to each other, please.',
  },
  {
    key: 'b06',
    customerKey: 'customer3',
    hotelKey: 'h4',
    rooms: [{ roomKey: 'h4-standard-twin', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: -100,
    checkOutOffset: -98,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 15,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },
  {
    key: 'b07',
    customerKey: 'customer3',
    hotelKey: 'h5',
    rooms: [{ roomKey: 'h5-pine-standard', quantity: 1, adults: 2, children: 1 }],
    checkInOffset: -40,
    checkOutOffset: -37,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 18,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b08',
    customerKey: 'customer4',
    hotelKey: 'h1',
    rooms: [
      { roomKey: 'h1-standard-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -90,
    checkOutOffset: -88,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 12,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },
  {
    key: 'b09',
    customerKey: 'customer5',
    hotelKey: 'h3',
    rooms: [
      { roomKey: 'h3-superior-ocean', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -55,
    checkOutOffset: -53,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 22,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },
  {
    key: 'b10',
    customerKey: 'customer1',
    hotelKey: 'h3',
    rooms: [
      { roomKey: 'h3-deluxe-balcony', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -10,
    checkOutOffset: -9,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 14,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b11',
    customerKey: 'customer4',
    hotelKey: 'h7',
    rooms: [{ roomKey: 'h7-garden-standard', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: -120,
    checkOutOffset: -115,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 35,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b12',
    customerKey: 'customer5',
    hotelKey: 'h4',
    rooms: [{ roomKey: 'h4-family-room', quantity: 1, adults: 2, children: 2 }],
    checkInOffset: -25,
    checkOutOffset: -22,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 21,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },

  // ---- CONFIRMED stays (in the future, inventory reserved) ----
  {
    key: 'b13',
    customerKey: 'customer1',
    hotelKey: 'h1',
    rooms: [{ roomKey: 'h1-deluxe-city', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 10,
    checkOutOffset: 12,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 5,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b14',
    customerKey: 'customer2',
    hotelKey: 'h2',
    rooms: [{ roomKey: 'h2-garden-view', quantity: 1, adults: 2, children: 1 }],
    checkInOffset: 5,
    checkOutOffset: 8,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 3,
    payment: { method: 'CASH', status: 'PENDING' },
  },
  {
    key: 'b15',
    customerKey: 'customer3',
    hotelKey: 'h3',
    rooms: [
      { roomKey: 'h3-superior-ocean', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 3,
    checkOutOffset: 5,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 2,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b16',
    customerKey: 'customer4',
    hotelKey: 'h4',
    rooms: [{ roomKey: 'h4-standard-twin', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 20,
    checkOutOffset: 22,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 6,
    payment: { method: 'CASH', status: 'PENDING' },
  },
  {
    key: 'b17',
    customerKey: 'customer5',
    hotelKey: 'h5',
    rooms: [{ roomKey: 'h5-pine-deluxe', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 14,
    checkOutOffset: 16,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 10,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b18',
    customerKey: 'customer1',
    hotelKey: 'h6',
    rooms: [{ roomKey: 'h6-coral-deluxe', quantity: 1, adults: 2, children: 1 }],
    checkInOffset: 30,
    checkOutOffset: 34,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 8,
    payment: { method: 'CASH', status: 'PENDING' },
  },

  // ---- PENDING stays (inventory reserved until expiry) ----
  {
    key: 'b19',
    customerKey: 'customer2',
    hotelKey: 'h1',
    rooms: [
      { roomKey: 'h1-standard-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 2,
    checkOutOffset: 4,
    status: BookingStatus.PENDING,
    createdDaysBeforeCheckIn: 0,
    payment: { method: 'CASH', status: 'PENDING' },
  },
  {
    key: 'b20',
    customerKey: 'customer3',
    hotelKey: 'h7',
    rooms: [{ roomKey: 'h7-river-deluxe', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 7,
    checkOutOffset: 9,
    status: BookingStatus.PENDING,
    createdDaysBeforeCheckIn: 1,
    payment: { method: 'STRIPE', status: 'FAILED' },
  },
  {
    key: 'b21',
    customerKey: 'customer4',
    hotelKey: 'h8',
    rooms: [
      { roomKey: 'h8-beach-bungalow', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 40,
    checkOutOffset: 42,
    status: BookingStatus.PENDING,
    createdDaysBeforeCheckIn: 0,
  },
  {
    key: 'b22',
    customerKey: 'customer5',
    hotelKey: 'h2',
    rooms: [{ roomKey: 'h2-lake-deluxe', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 6,
    checkOutOffset: 7,
    status: BookingStatus.PENDING,
    createdDaysBeforeCheckIn: 2,
    payment: { method: 'CASH', status: 'PENDING' },
  },

  // ---- CANCELLED stays (inventory released) ----
  {
    key: 'b23',
    customerKey: 'customer1',
    hotelKey: 'h3',
    rooms: [
      { roomKey: 'h3-deluxe-balcony', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 15,
    checkOutOffset: 17,
    status: BookingStatus.CANCELLED,
    createdDaysBeforeCheckIn: 7,
    cancelDaysBeforeCheckIn: 4,
    cancelReason: 'Booking cancelled by customer',
  },
  {
    key: 'b24',
    customerKey: 'customer2',
    hotelKey: 'h4',
    rooms: [
      { roomKey: 'h4-superior-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 9,
    checkOutOffset: 11,
    status: BookingStatus.CANCELLED,
    createdDaysBeforeCheckIn: 20,
    cancelDaysBeforeCheckIn: 10,
    cancelReason: 'Booking cancelled by customer',
    payment: { method: 'STRIPE', status: 'REFUNDED' },
  },
  {
    key: 'b25',
    customerKey: 'customer3',
    hotelKey: 'h6',
    rooms: [
      { roomKey: 'h6-coral-superior', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: 25,
    checkOutOffset: 27,
    status: BookingStatus.CANCELLED,
    createdDaysBeforeCheckIn: 12,
    cancelDaysBeforeCheckIn: 6,
    cancelReason: 'Booking cancelled by partner',
    payment: { method: 'CASH', status: 'PENDING' },
  },
  {
    key: 'b26',
    customerKey: 'customer4',
    hotelKey: 'h7',
    rooms: [{ roomKey: 'h7-garden-standard', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 12,
    checkOutOffset: 14,
    status: BookingStatus.CANCELLED,
    createdDaysBeforeCheckIn: 5,
    cancelDaysBeforeCheckIn: 3,
    cancelReason: 'Booking cancelled by customer',
  },

  // ---- EXPIRED holds (never paid, inventory released) ----
  {
    key: 'b27',
    customerKey: 'customer5',
    hotelKey: 'h1',
    rooms: [
      { roomKey: 'h1-standard-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -20,
    checkOutOffset: -18,
    status: BookingStatus.EXPIRED,
    createdDaysBeforeCheckIn: 1,
  },
  {
    key: 'b28',
    customerKey: 'customer1',
    hotelKey: 'h4',
    rooms: [
      { roomKey: 'h4-superior-double', quantity: 1, adults: 2, children: 0 },
    ],
    checkInOffset: -35,
    checkOutOffset: -33,
    status: BookingStatus.EXPIRED,
    createdDaysBeforeCheckIn: 2,
    payment: { method: 'STRIPE', status: 'FAILED' },
  },

  // ---- Expanded-catalog stays (hotels h11 and later) ----
  {
    key: 'b29',
    customerKey: 'customer6',
    hotelKey: 'h11',
    rooms: [{ roomKey: 'h11-deluxe-king', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: -35,
    checkOutOffset: -32,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 18,
    payment: { method: 'STRIPE', status: 'SUCCESS' },
  },
  {
    key: 'b30',
    customerKey: 'customer7',
    hotelKey: 'h22',
    rooms: [{ roomKey: 'h22-sea-view-deluxe', quantity: 1, adults: 2, children: 1 }],
    checkInOffset: -50,
    checkOutOffset: -47,
    status: BookingStatus.COMPLETED,
    createdDaysBeforeCheckIn: 28,
    payment: { method: 'CASH', status: 'SUCCESS' },
  },
  {
    key: 'b31',
    customerKey: 'customer8',
    hotelKey: 'h25',
    rooms: [{ roomKey: 'h25-beach-villa', quantity: 1, adults: 2, children: 0 }],
    checkInOffset: 18,
    checkOutOffset: 21,
    status: BookingStatus.CONFIRMED,
    createdDaysBeforeCheckIn: 7,
    payment: { method: 'CASH', status: 'PENDING' },
  },
];

// Bookings whose nights occupy inventory: PENDING holds it until expiry, and
// CONFIRMED keeps it until check-out. Cancelled, expired and completed stays
// have already released their nights.
export const RESERVING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
];

export function stayDatesOf(booking: BookingSeed): string[] {
  return stayNights(
    dayOffset(booking.checkInOffset),
    dayOffset(booking.checkOutOffset),
  );
}

// -----------------------------------------------------------------------------
// Reviews
// -----------------------------------------------------------------------------

export interface ReviewSeed {
  key: string;
  bookingKey: string;
  rating: number;
  comment: string;
  createdDaysAfterCheckOut: number;
  partnerReply?: string;
  repliedDaysAfterReview?: number;
}

export const REVIEWS: ReviewSeed[] = [
  {
    key: 'r01',
    bookingKey: 'b01',
    rating: 5,
    comment:
      'Phòng sạch sẽ, nhân viên thân thiện và vị trí rất thuận tiện để đi bộ ra hồ Hoàn Kiếm. ' +
      'Bữa sáng đa dạng, sẽ quay lại lần sau.',
    createdDaysAfterCheckOut: 2,
    partnerReply:
      'Cảm ơn anh/chị đã lưu trú tại Hà Nội Pearl. Chúng tôi rất vui khi anh/chị hài lòng và mong được đón tiếp lần tới.',
    repliedDaysAfterReview: 1,
  },
  {
    key: 'r02',
    bookingKey: 'b02',
    rating: 4,
    comment:
      'Great location and a lovely balcony view. The room was quiet at night. ' +
      'Breakfast could use more vegetarian options.',
    createdDaysAfterCheckOut: 3,
  },
  {
    key: 'r03',
    bookingKey: 'b04',
    rating: 3,
    comment:
      'View hồ đẹp nhưng cách âm chưa tốt, buổi tối nghe rõ tiếng ngoài hành lang. ' +
      'Nhân viên lễ tân thì rất nhiệt tình.',
    createdDaysAfterCheckOut: 1,
    partnerReply:
      'Cảm ơn anh/chị đã góp ý. Chúng tôi đang nâng cấp cửa phòng để giảm tiếng ồn.',
    repliedDaysAfterReview: 2,
  },
  {
    key: 'r04',
    bookingKey: 'b05',
    rating: 5,
    comment:
      'Tuyệt vời! Phòng rộng, ban công nhìn thẳng ra biển Mỹ Khê. Nhân viên hỗ trợ ' +
      'đặt xe rất nhanh.',
    createdDaysAfterCheckOut: 4,
  },
  {
    key: 'r05',
    bookingKey: 'b06',
    rating: 4,
    comment:
      'Good value for money in District 1. The room is small but clean, and the ' +
      'staff helped us book a city tour.',
    createdDaysAfterCheckOut: 2,
    partnerReply:
      'Thank you for staying with us. We are glad our team could help with the tour.',
    repliedDaysAfterReview: 1,
  },
  {
    key: 'r06',
    bookingKey: 'b07',
    rating: 2,
    comment:
      'Phòng hơi ẩm và có mùi, phải mở cửa sổ khá lâu mới hết. Được cái cảnh quan ' +
      'rừng thông khá đẹp.',
    createdDaysAfterCheckOut: 5,
  },
  {
    key: 'r07',
    bookingKey: 'b08',
    rating: 3,
    comment:
      'Phòng ốc ổn, vị trí trung tâm phố cổ. Tiếng ồn buổi tối hơi lớn do gần chợ đêm.',
    createdDaysAfterCheckOut: 6,
    partnerReply:
      'Cảm ơn anh/chị đã chia sẻ. Chúng tôi có sẵn nút tai và phòng phía trong yên tĩnh hơn cho lần sau.',
    repliedDaysAfterReview: 3,
  },
  {
    key: 'r08',
    bookingKey: 'b11',
    rating: 4,
    comment:
      'Yên tĩnh, gần phố cổ và có xe đạp miễn phí. Đồ ăn sáng đơn giản nhưng ngon.',
    createdDaysAfterCheckOut: 2,
  },
  {
    key: 'r09',
    bookingKey: 'b29',
    rating: 5,
    comment:
      'Excellent business hotel in District 1 — fast Wi-Fi, quiet rooms and a ' +
      'breakfast buffet that starts early enough for a 7am meeting.',
    createdDaysAfterCheckOut: 2,
    partnerReply:
      'Thank you for the kind words. We look forward to welcoming you back on your next trip to Ho Chi Minh City.',
    repliedDaysAfterReview: 1,
  },
  {
    key: 'r10',
    bookingKey: 'b30',
    rating: 4,
    comment:
      'Ban công nhìn ra biển rất đẹp, hồ bơi sạch và nhân viên nhiệt tình. ' +
      'Chỉ hơi đông vào cuối tuần nên bữa sáng phải chờ một chút.',
    createdDaysAfterCheckOut: 3,
  },
];
