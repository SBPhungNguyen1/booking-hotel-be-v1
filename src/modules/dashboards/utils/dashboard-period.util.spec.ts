import {
  aggregateMoneyToMinor,
  formatAggregateMoney,
  netRevenueByCurrency,
  netRevenueByHotel,
  netRevenueTimeSeries,
  resolveDashboardPeriod,
  zeroFillDailyCounts,
} from './dashboard-period.util.js';

const now = new Date('2026-12-13T05:00:00.000Z');

describe('resolveDashboardPeriod', () => {
  it('defaults to the current calendar month through today', () => {
    const period = resolveDashboardPeriod(
      undefined,
      undefined,
      'Asia/Ho_Chi_Minh',
      now,
    );

    expect(period.from).toBe('2026-12-01');
    expect(period.to).toBe('2026-12-13');
    expect(period.start).toEqual(new Date('2026-11-30T17:00:00.000Z'));
    expect(period.endExclusive).toEqual(
      new Date('2026-12-13T17:00:00.000Z'),
    );
  });

  it('uses today when only from is provided', () => {
    const period = resolveDashboardPeriod(
      '2026-11-01',
      undefined,
      'Asia/Ho_Chi_Minh',
      now,
    );

    expect(period).toMatchObject({ from: '2026-11-01', to: '2026-12-13' });
  });

  it('uses the first day of the current month when only to is provided', () => {
    const period = resolveDashboardPeriod(
      undefined,
      '2026-12-20',
      'Asia/Ho_Chi_Minh',
      now,
    );

    expect(period).toMatchObject({ from: '2026-12-01', to: '2026-12-20' });
  });

  it('rejects a start date after the end date', () => {
    expect(() =>
      resolveDashboardPeriod(
        '2026-12-20',
        '2026-12-01',
        'Asia/Ho_Chi_Minh',
        now,
      ),
    ).toThrow(RangeError);
  });
});

describe('dashboard money aggregation', () => {
  it('parses and formats large aggregates without floating point', () => {
    const minor = aggregateMoneyToMinor('123456789012.34');

    expect(minor).toBe(12345678901234n);
    expect(formatAggregateMoney(minor)).toBe('123456789012.34');
  });

  it('keeps currencies separate and subtracts refunds', () => {
    const result = netRevenueByCurrency(
      [
        { currency: 'VND', amount: '100.00' },
        { currency: 'VND', amount: '50.50' },
        { currency: 'USD', amount: '20.00' },
      ],
      [
        { currency: 'VND', amount: '10.50' },
        { currency: 'USD', amount: '5.00' },
      ],
    );

    expect(result).toEqual([
      { currency: 'USD', amount: '15.00' },
      { currency: 'VND', amount: '140.00' },
    ]);
  });

  it('merges daily revenue per currency with zero-safe refunds', () => {
    const result = netRevenueTimeSeries(
      [
        { date: '2026-12-01', currency: 'VND', amount: '100.00' },
        { date: '2026-12-02', currency: 'USD', amount: '20.00' },
      ],
      [{ date: '2026-12-01', currency: 'VND', amount: '100.00' }],
    );

    expect(result).toEqual([
      { date: '2026-12-01', amounts: [{ currency: 'VND', amount: '0.00' }] },
      { date: '2026-12-02', amounts: [{ currency: 'USD', amount: '20.00' }] },
    ]);
  });

  it('merges hotel revenue per currency', () => {
    const result = netRevenueByHotel(
      [
        { hotel_id: 'hotel-1', currency: 'VND', amount: '100.00' },
        { hotel_id: 'hotel-2', currency: 'VND', amount: '50.00' },
      ],
      [{ hotel_id: 'hotel-1', currency: 'VND', amount: '10.00' }],
    );

    expect(result.get('hotel-1')).toEqual([
      { currency: 'VND', amount: '90.00' },
    ]);
    expect(result.get('hotel-2')).toEqual([
      { currency: 'VND', amount: '50.00' },
    ]);
  });

  it('zero-fills every date in a short range', () => {
    const result = zeroFillDailyCounts('2026-12-01', '2026-12-03', [
      { date: '2026-12-02', count: '4' },
    ]);

    expect(result).toEqual([
      { date: '2026-12-01', count: 0 },
      { date: '2026-12-02', count: 4 },
      { date: '2026-12-03', count: 0 },
    ]);
  });
});
