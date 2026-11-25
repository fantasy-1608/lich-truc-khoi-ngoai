import {
  HolidayTourPeriod,
  RotationConfig,
  RotationRoster,
  RotationVersion,
  ScheduleSnapshotEntry,
} from '../types';
import { START_DATE } from '../constants';

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};
export const dayNumber = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};
export const validDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && dateKey(parseDate(s)) === s;
export const nextCycleMonth = (month: string) => {
  const d = parseDate(month + '-01');
  d.setMonth(d.getMonth() + 3);
  return dateKey(d).slice(0, 7);
};
export const earliestRotationDate = () => {
  const d = new Date();
  return dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 1));
};
export const rosterAt = (config: RotationConfig, key: string): RotationRoster =>
  [...config.versions].reverse().find((v) => v.effectiveDate <= key)?.roster ?? config.baseline;
export const tourLabel = (roster: RotationRoster, id: string) => {
  const t = roster.tours.find((t) => t.id === id);
  return t?.name || roster.doctors.find((d) => d.id === t?.doctorIds[0])?.name || id;
};

export function swapPreceding(order: string[], pivot: string) {
  if (order.length !== 4 || new Set(order).size !== 4)
    throw Error('Xoay định kỳ yêu cầu đúng 4 tua khác nhau.');
  const i = order.indexOf(pivot);
  if (i < 0) throw Error('Không tìm thấy tua mốc.');
  const j = (i + order.length - 1) % order.length;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return { order: next, partner: order[j] };
}

// Compute the original phase once. Versions exchange positions, never restart the cycle.
export function standardTour(key: string, roster: RotationRoster): string | undefined {
  const order = roster.tourOrder;
  if (!order.length) return undefined;
  const anchor =
    roster.rotationStartDate && key >= roster.rotationStartDate
      ? roster.rotationStartDate
      : dateKey(START_DATE);
  const n = dayNumber(key) - dayNumber(anchor);
  if (n < 0) return undefined;
  const mod = (x: number, l: number) => ((x % l) + l) % l;
  const h = roster.holidaySchedule;
  if (!h.startDate || !h.endDate || !h.holidayTourId || key < h.startDate)
    return order[mod(n, order.length)];
  const extended = [...order];
  extended.splice(
    Math.max(0, Math.min(h.holidayInsertionIndex ?? order.length, order.length)),
    0,
    h.holidayTourId,
  );
  const start = order[mod(dayNumber(h.startDate) - dayNumber(anchor), order.length)];
  const ix = extended.indexOf(start);
  if (key <= h.endDate)
    return extended[mod(ix + dayNumber(key) - dayNumber(h.startDate), extended.length)];
  const duration = dayNumber(h.endDate) - dayNumber(h.startDate) + 1;
  let next = mod(ix + duration, extended.length);
  if (extended[next] === h.holidayTourId) next = mod(next + 1, extended.length);
  return order[
    mod(order.indexOf(extended[next]) + dayNumber(key) - dayNumber(h.endDate) - 1, order.length)
  ];
}

const normalizeHolidayPeriod = (period: HolidayTourPeriod): HolidayTourPeriod => {
  const doctors = period.doctors.map((d) => d.trim()).filter(Boolean);
  return {
    ...period,
    id: period.id.trim(),
    name: period.name.trim(),
    startDate: period.startDate.trim(),
    endDate: period.endDate.trim(),
    tourName: period.tourName.trim(),
    doctors,
    insertionIndex: Number(period.insertionIndex),
  };
};

const holidayPeriodsMatch = (a: HolidayTourPeriod, b: HolidayTourPeriod): boolean =>
  a.id === b.id &&
  a.name === b.name &&
  a.startDate === b.startDate &&
  a.endDate === b.endDate &&
  a.tourName === b.tourName &&
  a.insertionIndex === b.insertionIndex &&
  a.doctors.length === b.doctors.length &&
  a.doctors.every((doc, index) => doc === b.doctors[index]);

export function validateHolidayPeriods(
  periods: HolidayTourPeriod[],
  existingPeriods: HolidayTourPeriod[] = [],
  minEditableDate?: string,
): HolidayTourPeriod[] {
  const normalizedList = periods.map(normalizeHolidayPeriod);
  const seenIds = new Set<string>();

  for (const period of normalizedList) {
    if (!period.id) throw Error('Mã kỳ chèn tua không hợp lệ.');
    if (seenIds.has(period.id)) throw Error('Mã kỳ chèn tua bị trùng.');
    seenIds.add(period.id);

    if (!period.name) throw Error('Vui lòng nhập tên kỳ Lễ / Tết.');
    if (!period.tourName) throw Error('Vui lòng nhập tên tua mới (ví dụ: Tua Tết).');
    if (!validDate(period.startDate) || !validDate(period.endDate))
      throw Error('Ngày bắt đầu hoặc ngày kết thúc không hợp lệ.');
    if (period.startDate > period.endDate)
      throw Error('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.');
    if (
      !Number.isInteger(period.insertionIndex) ||
      period.insertionIndex < 0 ||
      period.insertionIndex > 4
    )
      throw Error('Vị trí chèn tua phải nằm trong khoảng từ 0 đến 4.');
    if (period.doctors.length < 1 || period.doctors.length > 6)
      throw Error('Tua trực lễ phải có từ 1 đến 6 bác sĩ.');

    const doctorKeys = period.doctors.map((d) => normalized(d));
    if (new Set(doctorKeys).size !== doctorKeys.length)
      throw Error('Danh sách bác sĩ trong tua lễ bị trùng tên.');
  }

  const sorted = [...normalizedList].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i - 1].endDate >= sorted[i].startDate) {
      throw Error(`Khoảng ngày của "${sorted[i - 1].name}" bị chồng lấn với "${sorted[i].name}".`);
    }
  }

  if (minEditableDate) {
    const frozenExisting = existingPeriods
      .map(normalizeHolidayPeriod)
      .filter((p) => p.startDate < minEditableDate);

    for (const frozen of frozenExisting) {
      const matched = sorted.find((p) => p.id === frozen.id);
      if (!matched || !holidayPeriodsMatch(frozen, matched)) {
        throw Error('Không thể sửa hoặc xóa kỳ lễ thuộc tháng đã đóng băng.');
      }
    }

    for (const period of sorted) {
      if (period.startDate < minEditableDate && !frozenExisting.some((f) => f.id === period.id)) {
        throw Error('Ngày bắt đầu kỳ lễ phải từ tháng chưa đóng băng trở đi.');
      }
    }
  }

  return sorted;
}

export type ResolvedRotationSlot =
  | { slot: number }
  | { slot: -1; holidayPeriod: HolidayTourPeriod };

export function resolveRotationSlot(
  key: string,
  config: RotationConfig,
): ResolvedRotationSlot | undefined {
  const baseOrder = config.baseline.tourOrder;
  if (!baseOrder.length) return undefined;

  const anchor =
    config.baseline.rotationStartDate && key >= config.baseline.rotationStartDate
      ? config.baseline.rotationStartDate
      : dateKey(START_DATE);
  if (dayNumber(key) < dayNumber(anchor)) return undefined;

  const mod = (x: number, l: number) => ((x % l) + l) % l;
  let curAnchorDay = dayNumber(anchor);
  let curBaseSlot = 0;

  const sorted = [...(config.holidayPeriods ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );

  for (const p of sorted) {
    if (key < p.startDate) break;
    const pStart = dayNumber(p.startDate);
    const pEnd = dayNumber(p.endDate);
    if (pStart < curAnchorDay) continue;

    const slotAtStart = mod(curBaseSlot + (pStart - curAnchorDay), 4);
    const prevSlot = mod(slotAtStart - 1, 4);
    const ins = Math.max(0, Math.min(p.insertionIndex, 4));
    const extended = [0, 1, 2, 3];
    extended.splice(ins, 0, -1);

    const ix = mod(extended.indexOf(prevSlot) + 1, 5);
    if (key <= p.endDate) {
      const val = extended[mod(ix + (dayNumber(key) - pStart), 5)];
      return val === -1 ? { slot: -1, holidayPeriod: p } : { slot: val };
    }

    const duration = pEnd - pStart + 1;
    let afterIdx = mod(ix + duration, 5);
    if (extended[afterIdx] === -1) afterIdx = mod(afterIdx + 1, 5);
    curBaseSlot = extended[afterIdx];
    curAnchorDay = pEnd + 1;
  }

  return { slot: mod(curBaseSlot + (dayNumber(key) - curAnchorDay), 4) };
}

export interface RotationMonthData {
  scheduleSnapshots?: Record<string, ScheduleSnapshotEntry>;
  doctorOverrides?: Record<string, string[]>;
  tourOverrides?: Record<string, string>;
}
export interface ResolvedDay {
  doctors: string[];
  tourId?: string;
  tourName?: string;
  pinned: boolean;
  source: 'doctor' | 'snapshot' | 'tour' | 'rotation';
}
export function resolveDay(
  key: string,
  config: RotationConfig,
  data: RotationMonthData,
): ResolvedDay {
  const roster = rosterAt(config, key);
  const doctors = data.doctorOverrides?.[key] ?? roster.holidaySchedule.doctorOverrides[key];
  if (doctors) return { doctors, tourName: doctors[0], pinned: true, source: 'doctor' };
  const snap = data.scheduleSnapshots?.[key];
  // Snapshot is a roster of names, not a reference to mutable global tour IDs.
  if (snap)
    return {
      doctors: snap.doctors,
      tourId: snap.tourId,
      tourName: snap.tourName ?? snap.doctors[0],
      pinned: true,
      source: 'snapshot',
    };
  if (data.tourOverrides?.[key]) {
    const id = data.tourOverrides[key];
    const tour = config.baseline.tours.find((t) => t.id === id);
    const names =
      tour?.doctorIds
        .map((docId) => config.baseline.doctors.find((d) => d.id === docId)?.name)
        .filter((n): n is string => !!n) ?? [];
    return {
      doctors: names,
      tourId: id,
      tourName: tour?.name ?? names[0],
      pinned: true,
      source: 'tour',
    };
  }
  let id: string | undefined;
  if (config.holidayPeriods?.length) {
    const resolvedSlot = resolveRotationSlot(key, config);
    if (!resolvedSlot) {
      return { doctors: [], pinned: false, source: 'rotation' };
    }
    if ('holidayPeriod' in resolvedSlot) {
      return {
        doctors: resolvedSlot.holidayPeriod.doctors,
        tourId: `holiday:${resolvedSlot.holidayPeriod.id}`,
        tourName: resolvedSlot.holidayPeriod.tourName || resolvedSlot.holidayPeriod.doctors[0],
        pinned: false,
        source: 'rotation',
      };
    }
    id = roster.tourOrder[resolvedSlot.slot];
  } else {
    const baselineId = standardTour(key, config.baseline);
    const slot = baselineId ? config.baseline.tourOrder.indexOf(baselineId) : -1;
    id = slot >= 0 ? roster.tourOrder[slot] : baselineId;
  }
  const tour = roster.tours.find((t) => t.id === id);
  const names =
    tour?.doctorIds
      .map((docId) => roster.doctors.find((d) => d.id === docId)?.name)
      .filter((n): n is string => !!n) ?? [];
  return {
    doctors: names,
    tourId: id,
    tourName: tour?.name ?? names[0],
    pinned: false,
    source: 'rotation',
  };
}
export function validateRoster(roster: RotationRoster) {
  if (roster.tourOrder.length !== 4 || new Set(roster.tourOrder).size !== 4)
    throw Error('Cần đúng 4 tua khác nhau.');
  for (const id of roster.tourOrder) {
    const t = roster.tours.find((t) => t.id === id);
    if (
      !t ||
      t.doctorIds.length < 4 ||
      t.doctorIds.some((id) => !roster.doctors.some((d) => d.id === id && d.name.trim()))
    )
      throw Error('Mỗi tua cần ít nhất 4 bác sĩ hợp lệ; hãy điền các ô trống.');
    if (new Set(t.doctorIds).size !== t.doctorIds.length)
      throw Error('Một bác sĩ đang được chọn hai lần trong cùng tua.');
  }
}
export interface RotationWarning {
  date: string;
  previousDate: string;
  kind: 'consecutive' | 'recovery' | 'saturday' | 'sunday' | 'weekend';
  doctors: string[];
}
export interface RotationPreview {
  rows: { date: string; before: ResolvedDay; after: ResolvedDay }[];
  warnings: RotationWarning[];
  gaps: { tourId: string; previousDate?: string; nextDate?: string; restDays?: number }[];
  pinnedDates: string[];
}
const normalized = (s: string) => s.trim().toLocaleLowerCase('vi-VN');
const overlap = (a: string[], b: string[]) =>
  a.filter((n) => b.some((m) => normalized(n) === normalized(m)));
export function previewRotation(
  config: RotationConfig,
  version: RotationVersion,
  data: RotationMonthData,
): RotationPreview {
  const next = { ...config, versions: [...config.versions, version] };
  const start = addDays(version.effectiveDate, -14),
    end = addDays(version.effectiveDate, 14);
  const rows: RotationPreview['rows'] = [];
  const warnings: RotationWarning[] = [];
  for (let key = start; key <= end; key = addDays(key, 1)) {
    const before = resolveDay(key, config, data),
      after = resolveDay(key, next, data);
    rows.push({ date: key, before, after });
    if (key < version.effectiveDate) continue;
    for (const diff of [1, 2, 7]) {
      const prior = addDays(key, -diff);
      const actual = resolveDay(prior, next, data),
        old = resolveDay(prior, config, data);
      const people = overlap(after.doctors, actual.doctors);
      const oldPeople = overlap(before.doctors, old.doctors);
      const weekday = parseDate(key).getDay();
      if (people.length && (diff !== 7 || weekday === 0 || weekday === 6)) {
        // Surface new risks only; pre-existing pins are separately identified.
        const added = people.filter((n) => !oldPeople.some((m) => normalized(m) === normalized(n)));
        if (diff === 1 ? people.length > 0 : added.length > 0)
          warnings.push({
            date: key,
            previousDate: prior,
            kind:
              diff === 1
                ? 'consecutive'
                : diff === 2
                  ? 'recovery'
                  : weekday === 6
                    ? 'saturday'
                    : 'sunday',
            doctors: diff === 1 ? people : added,
          });
      }
    }
    if ([0, 6].includes(parseDate(key).getDay())) {
      const priorWeekendOffsets = parseDate(key).getDay() === 6 ? [6, 7] : [7, 8];
      for (const diff of priorWeekendOffsets.filter((d) => d !== 7)) {
        const prior = addDays(key, -diff),
          people = overlap(after.doctors, resolveDay(prior, next, data).doctors);
        const old = overlap(before.doctors, resolveDay(prior, config, data).doctors);
        const added = people.filter((n) => !old.some((m) => normalized(m) === normalized(n)));
        if (added.length)
          warnings.push({ date: key, previousDate: prior, kind: 'weekend', doctors: added });
      }
    }
  }
  const gaps = [version.pivotTourId, version.partnerTourId]
    .filter((id): id is string => !!id)
    .map((tourId) => {
      const identity = rosterAt(config, version.effectiveDate).tours.find((t) => t.id === tourId)
        ?.doctorIds[0];
      const name = rosterAt(config, version.effectiveDate).doctors.find(
        (d) => d.id === identity,
      )?.name;
      const matching = (day: ResolvedDay) =>
        day.tourId === tourId ||
        (!!name && day.doctors.some((n) => normalized(n) === normalized(name)));
      const previousDate = rows
        .filter((r) => r.date < version.effectiveDate && matching(r.after))
        .at(-1)?.date;
      const nextDate = rows.find((r) => r.date >= version.effectiveDate && matching(r.after))?.date;
      return {
        tourId,
        previousDate,
        nextDate,
        restDays:
          previousDate && nextDate ? dayNumber(nextDate) - dayNumber(previousDate) - 1 : undefined,
      };
    });
  return {
    rows,
    warnings,
    gaps,
    pinnedDates: rows
      .filter((r) => r.date >= version.effectiveDate && r.after.pinned)
      .map((r) => r.date),
  };
}

export interface HolidayPeriodPreviewRow {
  date: string;
  phase: 'before' | 'during' | 'after';
  before: ResolvedDay;
  after: ResolvedDay;
  isHolidayTour: boolean;
}

export interface HolidayPeriodPreview {
  rows: HolidayPeriodPreviewRow[];
  warnings: RotationWarning[];
}

export function previewHolidayPeriod(
  config: RotationConfig,
  candidatePeriods: HolidayTourPeriod[],
  period: HolidayTourPeriod,
  data: RotationMonthData,
): HolidayPeriodPreview {
  const nextConfig: RotationConfig = {
    ...config,
    holidayPeriods: candidatePeriods,
  };
  const scanStart = addDays(period.startDate, -3);
  const scanEnd = addDays(period.endDate, 4);
  const rows: HolidayPeriodPreviewRow[] = [];
  const warnings: RotationWarning[] = [];
  const warningEnd = addDays(period.endDate, 2);

  for (let key = scanStart; key <= scanEnd; key = addDays(key, 1)) {
    const before = resolveDay(key, config, data);
    const after = resolveDay(key, nextConfig, data);
    const phase = key < period.startDate ? 'before' : key <= period.endDate ? 'during' : 'after';
    rows.push({
      date: key,
      phase,
      before,
      after,
      isHolidayTour: after.tourId === `holiday:${period.id}`,
    });

    if (key >= period.startDate && key <= warningEnd) {
      for (const diff of [1, 2] as const) {
        const prior = addDays(key, -diff);
        const priorAfter = resolveDay(prior, nextConfig, data);
        const people = overlap(after.doctors, priorAfter.doctors);
        if (people.length > 0) {
          warnings.push({
            date: key,
            previousDate: prior,
            kind: diff === 1 ? 'consecutive' : 'recovery',
            doctors: people,
          });
        }
      }
    }
  }

  return { rows, warnings };
}

export const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
