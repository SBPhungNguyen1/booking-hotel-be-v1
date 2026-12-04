import type { RoomEntity } from '../rooms/entities/room.entity.js';

export interface BookingItemNightInput {
  stay_date: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
}

export interface PreparedBookingItem {
  room: RoomEntity;
  quantity: number;
  adults: number;
  children: number;
  unit_price_snapshot: string;
  subtotal: string;
  nights: BookingItemNightInput[];
}
