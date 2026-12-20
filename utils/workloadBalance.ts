import type { DepartmentAssignments, DepartmentRole } from '../types';
import { isScheduleDateFrozen } from './scheduleEditing';

export const SCORING = { trucChinh: 2, ungTruc: 1, pkdk: 1.5, pkdv: 1.5 } as const;

/** Chênh giữa người nhiều nhất và ít nhất: tới 3đ là cân bằng, trên 6đ là lệch nhiều. */
export const BALANCED_SPREAD = 3;
export const HIGH_SPREAD = 6;

const MAX_MOVES = 5;
const CAPACITY: Record<DepartmentRole, number> = { ungTruc: 2, pkdk: 2, pkdv: 1 };

export interface WorkloadRow {
  name: string;
  trucChinh: number;
  ungTruc: number;
  pkdk: number;
  pkdv: number;
  score: number;
  /** Những việc khoa người này từng được xếp. */
  roles: DepartmentRole[];
}

export interface MoveSuggestion {
  date: Date;
  role: DepartmentRole;
  from: string;
  to: string;
  next: string[];
}

export interface GapSuggestion {
  date: Date;
  role: DepartmentRole;
  to: string | null;
  next: string[];
}

/** Người đã được xếp việc dù đang trực hoặc ra trực. */
export interface ClashSuggestion {
  date: Date;
  role: DepartmentRole;
  from: string;
  reason: 'đang trực' | 'ra trực';
  to: string | null;
  next: string[];
}

export interface WorkloadInput {
  month: Date;
  doctors: string[];
  assignments: Record<string, Partial<DepartmentAssignments>>;
  getDoctorsForDate: (date: Date) => string[] | undefined;
  includeAll?: boolean;
  showPkdv?: boolean;
  isHoliday?: (date: Date) => boolean;
  now?: Date;
}

export interface WorkloadReport {
  /** Người được đưa vào so sánh, điểm cao trước. */
  compared: WorkloadRow[];
  /** Chỉ có trực chính, chưa từng được xếp việc khoa. */
  dutyOnly: WorkloadRow[];
  average: number;
  spread: number;
  level: 'ok' | 'warn' | 'high';
  /** Tháng hiện tại và đã qua bị khóa, không sửa phân công được. */
  locked: boolean;
  clashes: ClashSuggestion[];
  gaps: GapSuggestion[];
  moves: MoveSuggestion[];
}

const dateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const includes = (list: string[] | undefined, name: string) =>
  Boolean(list?.some((item) => same(item, name)));

export const buildWorkloadReport = ({
  month,
  doctors,
  assignments,
  getDoctorsForDate,
  includeAll = false,
  showPkdv = true,
  isHoliday = () => false,
  now = new Date(),
}: WorkloadInput): WorkloadReport => {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const days = Array.from(
    { length: new Date(year, monthIndex + 1, 0).getDate() },
    (_, index) => new Date(year, monthIndex, index + 1),
  );
  const locked = isScheduleDateFrozen(days[0], now);
  const roles: DepartmentRole[] = ['ungTruc', 'pkdk', 'pkdv'];

  const history = Object.values(assignments);
  const rows: WorkloadRow[] = [...new Set(doctors)].map((name) => {
    const row: WorkloadRow = {
      name,
      trucChinh: 0,
      ungTruc: 0,
      pkdk: 0,
      pkdv: 0,
      score: 0,
      roles: roles.filter((role) => history.some((day) => includes(day[role], name))),
    };
    days.forEach((date) => {
      if (includes(getDoctorsForDate(date), name)) row.trucChinh++;
      roles.forEach((role) => {
        if (includes(assignments[dateKey(date)]?.[role], name)) row[role]++;
      });
    });
    row.score =
      row.trucChinh * SCORING.trucChinh +
      row.ungTruc * SCORING.ungTruc +
      (row.pkdk + row.pkdv) * SCORING.pkdk;
    return row;
  });

  const byScore = (a: WorkloadRow, b: WorkloadRow) =>
    b.score - a.score || a.name.localeCompare(b.name, 'vi');
  const active = rows.filter((row) => row.score > 0 || row.roles.length > 0);
  const compared = active.filter((row) => includeAll || row.roles.length > 0).sort(byScore);
  const dutyOnly = active.filter((row) => !includeAll && row.roles.length === 0).sort(byScore);

  const average = compared.length
    ? compared.reduce((sum, row) => sum + row.score, 0) / compared.length
    : 0;
  const spread = compared.length > 1 ? compared[0].score - compared[compared.length - 1].score : 0;
  const level = spread <= BALANCED_SPREAD ? 'ok' : spread <= HIGH_SPREAD ? 'warn' : 'high';

  const clashes: ClashSuggestion[] = [];
  const gaps: GapSuggestion[] = [];
  const moves: MoveSuggestion[] = [];
  const report = {
    compared,
    dutyOnly,
    average,
    spread,
    level,
    locked,
    clashes,
    gaps,
    moves,
  } as const;

  const scores = new Map(compared.map((row) => [row.name, row.score]));
  const scoreOf = (name: string) => scores.get(name) ?? 0;
  const eligible = (row: WorkloadRow, role: DepartmentRole) =>
    row.roles.includes(role) || (row.roles.length === 0 && role !== 'pkdv');

  // Đang trực (trực chính hôm đó) hoặc ra trực (trực chính hôm trước).
  const dutyReason = (date: Date, name: string): ClashSuggestion['reason'] | null => {
    const yesterday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
    if (includes(getDoctorsForDate(date), name)) return 'đang trực';
    return includes(getDoctorsForDate(yesterday), name) ? 'ra trực' : null;
  };

  // Không xếp người đang trực, ra trực, hoặc đã có việc khác trong ngày.
  const isFree = (date: Date, name: string, planned: Partial<DepartmentAssignments>) =>
    !dutyReason(date, name) && !roles.some((role) => includes(planned[role], name));

  // Phân công dự kiến của từng ngày, để không gợi ý một người hai lần trong ngày.
  const plan = new Map<string, Partial<DepartmentAssignments>>();
  const plannedFor = (date: Date) => {
    const key = dateKey(date);
    const planned = plan.get(key) ?? { ...assignments[key] };
    plan.set(key, planned);
    return planned;
  };
  const pickFor = (date: Date, role: DepartmentRole) =>
    compared
      .filter((row) => eligible(row, role) && isFree(date, row.name, plannedFor(date)))
      .sort((a, b) => scoreOf(a.name) - scoreOf(b.name))[0];
  const activeRoles = roles.filter((role) => role !== 'pkdv' || showPkdv);

  days.forEach((date) => {
    activeRoles.forEach((role) => {
      const current = assignments[dateKey(date)]?.[role] ?? [];
      current.forEach((from) => {
        const reason = dutyReason(date, from);
        if (!reason) return;
        // Tháng đã khóa chỉ liệt kê, không gợi ý người thay.
        const pick = locked ? undefined : pickFor(date, role);
        const replace = (list: string[]) =>
          list.map((name) => (same(name, from) ? (pick?.name ?? name) : name));
        if (pick) {
          const planned = plannedFor(date);
          planned[role] = replace(planned[role] ?? []);
          scores.set(pick.name, scoreOf(pick.name) + SCORING[role]);
          if (scores.has(from)) scores.set(from, scoreOf(from) - SCORING[role]);
        }
        clashes.push({ date, role, from, reason, to: pick?.name ?? null, next: replace(current) });
      });
    });
  });
  if (locked || compared.length === 0) return report;

  const workDays = days.filter(
    (date) => date.getDay() !== 0 && date.getDay() !== 6 && !isHoliday(date),
  );

  // PKDV không phải ngày nào cũng mở: chỉ báo trống ở thứ đã từng xếp ít nhất 2 lần.
  const pkdvWeekdays = Object.entries(assignments)
    .filter(([, day]) => day.pkdv?.length)
    .map(([key]) => new Date(`${key}T00:00:00`).getDay());
  const needsRole = (date: Date, role: DepartmentRole) =>
    role !== 'pkdv' || pkdvWeekdays.filter((weekday) => weekday === date.getDay()).length >= 2;

  workDays.forEach((date) => {
    const planned = plannedFor(date);
    activeRoles.forEach((role) => {
      if (planned[role]?.length || !needsRole(date, role)) return;
      const pick = pickFor(date, role);
      const next = pick ? [pick.name] : [];
      if (pick) scores.set(pick.name, scoreOf(pick.name) + SCORING[role]);
      planned[role] = next;
      gaps.push({ date, role, to: pick?.name ?? null, next });
    });
  });

  // Sửa ca vi phạm và xếp đủ chỗ trước, chưa bàn tới chuyện chuyển việc.
  if (clashes.some((clash) => clash.to) || gaps.some((gap) => gap.to)) return report;

  const usedDays = new Set<string>();
  const findMove = (): MoveSuggestion | null => {
    const sorted = [...compared].sort((a, b) => scoreOf(b.name) - scoreOf(a.name));
    for (const high of sorted) {
      for (const low of [...sorted].reverse()) {
        const difference = scoreOf(high.name) - scoreOf(low.name);
        if (difference < BALANCED_SPREAD) break;
        for (const role of ['pkdk', 'pkdv', 'ungTruc'] as const) {
          if (!eligible(low, role) || SCORING[role] >= difference) continue;
          for (const date of workDays) {
            const key = dateKey(date);
            const planned = assignments[key];
            const current = planned?.[role];
            if (!current || current.length > CAPACITY[role] || usedDays.has(key)) continue;
            if (!includes(current, high.name) || !isFree(date, low.name, planned ?? {})) continue;
            const next = current.map((name) => (same(name, high.name) ? low.name : name));
            return { date, role, from: high.name, to: low.name, next };
          }
        }
      }
    }
    return null;
  };

  while (moves.length < MAX_MOVES) {
    const values = [...scores.values()];
    if (Math.max(...values) - Math.min(...values) <= BALANCED_SPREAD) break;
    const move = findMove();
    if (!move) break;
    moves.push(move);
    usedDays.add(dateKey(move.date));
    scores.set(move.from, scoreOf(move.from) - SCORING[move.role]);
    scores.set(move.to, scoreOf(move.to) + SCORING[move.role]);
  }
  moves.sort((a, b) => a.date.getTime() - b.date.getTime());

  return report;
};
