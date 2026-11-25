import { describe, it, expect } from 'vitest';
import { HolidayTourPeriod, RotationConfig, RotationRoster, RotationVersion } from '../types';
import {
  swapPreceding,
  resolveDay,
  previewRotation,
  previewHolidayPeriod,
  validateHolidayPeriods,
  nextCycleMonth,
  dayNumber,
  addDays,
  validateRoster,
} from '../utils/rotation';
const baseline: RotationRoster = {
  doctors: ['Tiến', 'Tuấn', 'Thuận', 'Tòng'].map((name, i) => ({
    id: 'd' + i,
    name: 'Bs. ' + name,
    isCtch: false,
  })),
  tours: [0, 1, 2, 3].map((i) => ({ id: 't' + i, doctorIds: ['d' + i] })),
  tourOrder: ['t0', 't1', 't2', 't3'],
  rotationStartDate: '2026-10-04',
  holidaySchedule: { startDate: null, endDate: null, doctorOverrides: {} },
};
const config: RotationConfig = { baseline, versions: [] };
const version = (date = '2026-11-02'): RotationVersion => ({
  id: 'test',
  effectiveDate: date,
  kind: 'swap',
  roster: { ...baseline, tourOrder: swapPreceding(baseline.tourOrder, 't0').order },
  pivotTourId: 't0',
  partnerTourId: 't3',
  createdAt: '2026-10-08T00:00:00Z',
  createdBy: 'test',
  cycleMonth: '2026-11',
});
describe('periodic rotation', () => {
  it('matches all three cyclic swaps without restarting the phase', () => {
    let order = baseline.tourOrder;
    const actual = [];
    for (let i = 0; i < 3; i++) {
      order = swapPreceding(order, 't0').order;
      const j = order.indexOf('t0');
      actual.push([...order.slice(j), ...order.slice(0, j)]);
    }
    expect(actual).toEqual([
      ['t0', 't3', 't1', 't2'],
      ['t0', 't2', 't3', 't1'],
      ['t0', 't1', 't2', 't3'],
    ]);
  });
  it('preserves past dates and the two unaffected tour slots', () => {
    const next = { ...config, versions: [version()] };
    expect(resolveDay('2026-11-01', next, {})).toEqual(resolveDay('2026-11-01', config, {}));
    for (const key of ['2026-11-02', '2026-11-03', '2026-11-06', '2026-11-07'])
      expect(resolveDay(key, next, {}).doctors).toEqual(resolveDay(key, config, {}).doctors);
    expect(resolveDay('2026-11-04', next, {}).doctors).toEqual(['Bs. Tiến']);
  });
  it('shows 2 and 4 rest days for a suitable crossing', () => {
    const p = previewRotation(config, version(), {});
    expect(p.gaps.map((g) => g.restDays)).toEqual([2, 4]);
  });
  it('detects the dangerous boundary with consecutive duties', () => {
    const p = previewRotation(config, version('2026-11-05'), {});
    expect(
      p.warnings.some(
        (w) =>
          w.kind === 'consecutive' && w.date === '2026-11-05' && w.doctors.includes('Bs. Tòng'),
      ),
    ).toBe(true);
  });
  it('never lets a mutable tour override shadow a frozen snapshot', () => {
    const d = {
      '2026-09-01': { doctors: ['Bs. Tiến', 'Bs. Tân'], tourName: 'Bs. Tiến', tourId: 'obsolete' },
    };
    expect(
      resolveDay('2026-09-01', config, {
        scheduleSnapshots: d,
        tourOverrides: { '2026-09-01': 't3' },
      }).doctors,
    ).toEqual(d['2026-09-01'].doctors);
  });
  it('preserves a manual name correction over the snapshot', () => {
    expect(
      resolveDay('2026-09-01', config, {
        scheduleSnapshots: { '2026-09-01': { doctors: ['Bs. A'] } },
        doctorOverrides: { '2026-09-01': ['Bs. B'] },
      }).doctors,
    ).toEqual(['Bs. B']);
  });
  it('detects real doctor overlap even if tour IDs differ', () => {
    const data = { doctorOverrides: { '2026-11-03': ['Bs. Tòng'], '2026-11-04': ['Bs. Tòng'] } };
    expect(
      previewRotation(config, version(), data).warnings.some((w) => w.kind === 'consecutive'),
    ).toBe(true);
  });
  it('pins future snapshots instead of overwriting separately published days', () => {
    const data = { scheduleSnapshots: { '2026-11-04': { doctors: ['Published'] } } };
    expect(previewRotation(config, version(), data).pinnedDates).toContain('2026-11-04');
    expect(resolveDay('2026-11-04', { ...config, versions: [version()] }, data).doctors).toEqual([
      'Published',
    ]);
  });
  it('keeps member changes versioned, with old names and membership intact', () => {
    const v = version();
    v.kind = 'members';
    v.roster = {
      ...baseline,
      doctors: baseline.doctors.map((d) => (d.id === 'd1' ? { ...d, name: 'New' } : d)),
    };
    const next = { ...config, versions: [v] };
    expect(resolveDay('2026-11-02', next, {}).doctors).toEqual(['New']);
    expect(resolveDay('2026-11-01', next, {}).doctors).toEqual(['Bs. Tiến']);
  });
  it('keeps legacy tour override names pinned when roster members change', () => {
    const v = version();
    v.kind = 'members';
    v.roster = {
      ...baseline,
      doctors: baseline.doctors.map((d) => ({ ...d, name: 'Changed ' + d.name })),
    };
    const data = { tourOverrides: { '2026-11-04': baseline.tourOrder[0] } };
    expect(resolveDay('2026-11-04', { ...config, versions: [v] }, data).doctors).toEqual(
      resolveDay('2026-11-04', config, data).doctors,
    );
  });
  it('handles leap days and fixed quarterly month boundaries', () => {
    expect(dayNumber('2028-03-01') - dayNumber('2028-02-28')).toBe(2);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(nextCycleMonth('2026-11')).toBe('2027-02');
  });
  it('rejects empty or repeated roster slots', () => {
    expect(() => swapPreceding(['a', 'a', 'b', 'c'], 'a')).toThrow();
    expect(() => validateRoster(baseline)).toThrow('ít nhất 4');
  });
});

describe('holiday tour periods (5th tour insertion)', () => {
  const makePeriod = (overrides: Partial<HolidayTourPeriod> = {}): HolidayTourPeriod => ({
    id: 'tet-2027',
    name: 'Tết Nguyên Đán 2027',
    startDate: '2027-02-05',
    endDate: '2027-02-12',
    tourName: 'Tua Tết',
    doctors: ['Bs. Tăng Cường A', 'Bs. Tăng Cường B'],
    insertionIndex: 2, // Sau t1, trước t2
    ...overrides,
  });

  it('inserts 5th tour during holiday and resumes 4-tour cycle seamlessly across all boundary lengths', () => {
    // Anchor 2026-10-04 = t0 -> 2027-02-05 (124 days) = t0
    // 1) 8-day period (2027-02-05 .. 2027-02-12): ends on Tua Tết
    const cfgEndOnHoliday: RotationConfig = { ...config, holidayPeriods: [makePeriod()] };
    expect(resolveDay('2027-02-04', cfgEndOnHoliday, {}).tourId).toBe('t3');
    expect(resolveDay('2027-02-05', cfgEndOnHoliday, {}).tourId).toBe('t0');
    expect(resolveDay('2027-02-06', cfgEndOnHoliday, {}).tourId).toBe('t1');
    expect(resolveDay('2027-02-07', cfgEndOnHoliday, {}).doctors).toEqual([
      'Bs. Tăng Cường A',
      'Bs. Tăng Cường B',
    ]);
    expect(resolveDay('2027-02-08', cfgEndOnHoliday, {}).tourId).toBe('t2');
    expect(resolveDay('2027-02-12', cfgEndOnHoliday, {}).tourName).toBe('Tua Tết');
    expect(resolveDay('2027-02-13', cfgEndOnHoliday, {}).tourId).toBe('t2');
    expect(resolveDay('2027-02-14', cfgEndOnHoliday, {}).tourId).toBe('t3');
    expect(resolveDay('2027-02-15', cfgEndOnHoliday, {}).tourId).toBe('t0');

    // 2) 7-day period (2027-02-05 .. 2027-02-11): day after endDate would have been Tua Tết -> skips to t2
    const cfgSkipHolidayNext: RotationConfig = {
      ...config,
      holidayPeriods: [makePeriod({ endDate: '2027-02-11' })],
    };
    expect(resolveDay('2027-02-11', cfgSkipHolidayNext, {}).tourId).toBe('t1');
    expect(resolveDay('2027-02-12', cfgSkipHolidayNext, {}).tourId).toBe('t2');
    expect(resolveDay('2027-02-13', cfgSkipHolidayNext, {}).tourId).toBe('t3');

    // 3) 9-day period (2027-02-05 .. 2027-02-13): ends on regular t2 -> next day is t3
    const cfgEndOnRegular: RotationConfig = {
      ...config,
      holidayPeriods: [makePeriod({ endDate: '2027-02-13' })],
    };
    expect(resolveDay('2027-02-13', cfgEndOnRegular, {}).tourId).toBe('t2');
    expect(resolveDay('2027-02-14', cfgEndOnRegular, {}).tourId).toBe('t3');

    // 4) 1-day period inserted right on 2027-02-07
    const cfgOneDay: RotationConfig = {
      ...config,
      holidayPeriods: [makePeriod({ startDate: '2027-02-07', endDate: '2027-02-07' })],
    };
    expect(resolveDay('2027-02-06', cfgOneDay, {}).tourId).toBe('t1');
    expect(resolveDay('2027-02-07', cfgOneDay, {}).tourName).toBe('Tua Tết');
    expect(resolveDay('2027-02-08', cfgOneDay, {}).tourId).toBe('t2');
  });

  it('chains multiple holiday periods across years without shifting earlier schedules', () => {
    const tet2027 = makePeriod({ id: 'tet-2027', startDate: '2027-02-05', endDate: '2027-02-12' });
    const tet2028 = makePeriod({
      id: 'tet-2028',
      name: 'Tết Nguyên Đán 2028',
      startDate: '2028-01-25',
      endDate: '2028-01-30',
      doctors: ['Bs. Tết 2028'],
      insertionIndex: 0,
    });
    const cfg2027: RotationConfig = { ...config, holidayPeriods: [tet2027] };
    const cfgBoth: RotationConfig = { ...config, holidayPeriods: [tet2027, tet2028] };

    expect(resolveDay('2027-02-10', cfgBoth, {})).toEqual(resolveDay('2027-02-10', cfg2027, {}));
    expect(resolveDay('2027-06-15', cfgBoth, {})).toEqual(resolveDay('2027-06-15', cfg2027, {}));

    const dayBefore2028 = resolveDay('2028-01-24', cfgBoth, {}).tourId;
    expect(dayBefore2028).toBe(resolveDay('2028-01-24', cfg2027, {}).tourId);
    // insertionIndex: 0 means Tua Tết 2028 sits at start of cycle (before t0)
    const seq2028 = [
      '2028-01-25',
      '2028-01-26',
      '2028-01-27',
      '2028-01-28',
      '2028-01-29',
      '2028-01-30',
    ].map((d) => resolveDay(d, cfgBoth, {}).tourName);
    expect(seq2028).toContain('Tua Tết');
    // After 2028-01-30, no consecutive duplicate regular tours
    const postSeq = ['2028-01-31', '2028-02-01', '2028-02-02', '2028-02-03'].map(
      (d) => resolveDay(d, cfgBoth, {}).tourId,
    );
    expect(new Set(postSeq).size).toBe(4);
  });

  it('works with quarterly swap RotationVersion and preserves snapshots/overrides precedence', () => {
    const swapped = version('2026-12-01');
    const cfgWithSwap: RotationConfig = {
      ...config,
      versions: [swapped],
      holidayPeriods: [makePeriod()],
    };
    expect(resolveDay('2027-02-07', cfgWithSwap, {}).tourName).toBe('Tua Tết');
    // Snapshot and doctorOverrides still take precedence over holidayPeriods
    expect(
      resolveDay('2027-02-07', cfgWithSwap, {
        scheduleSnapshots: { '2027-02-07': { doctors: ['Bs. Snapshot'] } },
      }).doctors,
    ).toEqual(['Bs. Snapshot']);
    expect(
      resolveDay('2027-02-07', cfgWithSwap, {
        doctorOverrides: { '2027-02-07': ['Bs. Override'] },
      }).doctors,
    ).toEqual(['Bs. Override']);
  });

  it('validates overlaps, invalid dates, empty doctors, and frozen period immutability', () => {
    const existing = [
      makePeriod({ id: 'old', name: 'Lễ cũ', startDate: '2026-11-10', endDate: '2026-11-12' }),
    ];
    expect(() =>
      validateHolidayPeriods(
        [
          makePeriod({
            id: 'old',
            name: 'Sửa lễ cũ',
            startDate: '2026-11-10',
            endDate: '2026-11-12',
          }),
        ],
        existing,
        '2026-12-01',
      ),
    ).toThrow('đóng băng');

    expect(() => validateHolidayPeriods([], existing, '2026-12-01')).toThrow('đóng băng');

    expect(() =>
      validateHolidayPeriods([
        makePeriod({ id: 'a', startDate: '2027-02-05', endDate: '2027-02-10' }),
        makePeriod({ id: 'b', startDate: '2027-02-10', endDate: '2027-02-12' }),
      ]),
    ).toThrow('chồng lấn');

    expect(() =>
      validateHolidayPeriods([makePeriod({ startDate: '2027-02-10', endDate: '2027-02-05' })]),
    ).toThrow('nhỏ hơn hoặc bằng');

    expect(() => validateHolidayPeriods([makePeriod({ doctors: [] })])).toThrow('1 đến 6');
  });

  it('flags consecutive duty warnings in previewHolidayPeriod when a doctor from previous day is in Tua 5', () => {
    // 2027-02-06 is t1 (Bs. Tuấn) and 2027-02-07 is Tua Tết
    const period = makePeriod({ doctors: ['Bs. Tuấn', 'Bs. Tăng Cường'] });
    const preview = previewHolidayPeriod(config, [period], period, {});
    expect(
      preview.warnings.some(
        (w) =>
          w.kind === 'consecutive' && w.date === '2027-02-07' && w.doctors.includes('Bs. Tuấn'),
      ),
    ).toBe(true);
  });
});
