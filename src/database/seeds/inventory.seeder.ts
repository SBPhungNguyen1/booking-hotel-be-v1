import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoomInventoryEntity } from '../../modules/room-inventories/entities/room-inventory.entity.js';
import { SeedContext } from './seed.context.js';
import {
  BOOKINGS,
  CLOSED_DATES,
  HOTELS,
  INVENTORY_END_OFFSET,
  INVENTORY_START_OFFSET,
  LIMITED_DATES,
  RESERVING_STATUSES,
  ROOM_TYPES,
  inventoryPrice,
  stayDatesOf,
} from './seed-data.js';
import { dayOffset, logger, money, seedId } from './seed.utils.js';

const INSERT_BATCH_SIZE = 500;

type InventoryRow = Partial<RoomInventoryEntity>;

/**
 * Daily inventory for every room type of an approved hotel.
 *
 * reserved_rooms is derived from the seeded PENDING and CONFIRMED bookings, so
 * the numbers match what the booking flow would have written. Completed,
 * cancelled and expired stays never hold inventory: their nights were released.
 */
export default class InventorySeeder implements Seeder {
  private readonly log = logger('Inventory');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const reserved = this.buildReservations();
    const dates = this.dateRange();
    const approvedHotels = new Set(
      HOTELS.filter((hotel) => hotel.status === HotelStatus.APPROVED).map(
        (hotel) => hotel.key,
      ),
    );

    const before = await dataSource
      .getRepository(RoomInventoryEntity)
      .count();

    for (const room of ROOM_TYPES) {
      if (!approvedHotels.has(room.hotelKey)) {
        continue;
      }

      const roomId = this.context.roomTypeId(room.key);
      const closedOffsets = new Set(CLOSED_DATES[room.key] ?? []);
      const limited = LIMITED_DATES[room.key];
      const limitedOffsets = new Set(limited?.offsets ?? []);
      const rows: InventoryRow[] = [];

      for (const date of dates) {
        const offset = this.offsetOf(date);
        const isClosed = closedOffsets.has(offset);
        const totalRooms =
          isClosed && limitedOffsets.has(offset)
            ? 0
            : limitedOffsets.has(offset)
              ? (limited?.total ?? room.totalRooms)
              : room.totalRooms;
        const reservedRooms =
          reserved.get(`${room.key}|${date}`)?.quantity ?? 0;

        if (isClosed && reservedRooms > 0) {
          throw new Error(
            `[Seeder] Room ${room.key} is closed on ${date} but a seeded booking reserves it`,
          );
        }

        if (reservedRooms > totalRooms) {
          throw new Error(
            `[Seeder] Room ${room.key} on ${date} reserves ${reservedRooms} of ${totalRooms} rooms`,
          );
        }

        rows.push({
          id: seedId(`inventory:${room.key}:${date}`),
          room_type_id: roomId,
          date,
          total_rooms: totalRooms,
          reserved_rooms: reservedRooms,
          price_per_night: money(inventoryPrice(room.key, date)),
          is_closed: isClosed,
        });
      }

      await this.insertRows(dataSource, rows);
    }

    const after = await dataSource
      .getRepository(RoomInventoryEntity)
      .count();

    this.log.info(`inventory rows created: ${after - before}`);
  }

  private async insertRows(
    dataSource: DataSource,
    rows: InventoryRow[],
  ): Promise<void> {
    for (let index = 0; index < rows.length; index += INSERT_BATCH_SIZE) {
      const batch = rows.slice(index, index + INSERT_BATCH_SIZE);

      // Existing rows are left untouched so a Partner's price edits survive a
      // second seed run. RETURNING only lists rows that were actually added.
      await dataSource
        .createQueryBuilder()
        .insert()
        .into(RoomInventoryEntity)
        .values(batch)
        .orIgnore()
        .execute();
    }
  }

  private buildReservations(): Map<string, { quantity: number }> {
    const reserved = new Map<string, { quantity: number }>();

    for (const booking of BOOKINGS) {
      if (!RESERVING_STATUSES.includes(booking.status)) {
        continue;
      }

      for (const date of stayDatesOf(booking)) {
        for (const room of booking.rooms) {
          const key = `${room.roomKey}|${date}`;
          const current = reserved.get(key);

          if (current) {
            current.quantity += room.quantity;
          } else {
            reserved.set(key, { quantity: room.quantity });
          }
        }
      }
    }

    return reserved;
  }

  private dateRange(): string[] {
    const dates: string[] = [];

    for (
      let offset = INVENTORY_START_OFFSET;
      offset <= INVENTORY_END_OFFSET;
      offset += 1
    ) {
      dates.push(dayOffset(offset));
    }

    return dates;
  }

  private offsetOf(date: string): number {
    const todayOffset = dayOffset(0);
    const dayMs = 86_400_000;

    return Math.round(
      (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayOffset}T00:00:00Z`)) /
        dayMs,
    );
  }
}
