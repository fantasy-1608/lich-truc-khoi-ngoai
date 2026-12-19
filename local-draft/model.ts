import type { DepartmentRole } from '../types';
import type { RotationMonthData } from '../utils/rotation';

// Only these leaves may be edited or synchronized. All other JSON stays opaque.
export const roles: DepartmentRole[] = ['ungTruc', 'pkdk', 'pkdv'];
export const roleLabels: Record<DepartmentRole, string> = {
  ungTruc: 'Ứng trực',
  pkdk: 'PKĐK',
  pkdv: 'PKDV',
};
export type MonthData = Record<string, unknown> &
  RotationMonthData & {
    departmentAssignments?: Record<string, Partial<Record<DepartmentRole, string[]>>>;
  };
export interface RemoteRecord {
  data: MonthData | null;
  updatedAt: string | null;
}
export interface Draft {
  version: 1;
  project: string;
  month: string;
  revision: number;
  savedAt: string;
  baseline: RemoteRecord;
  working: MonthData;
  // The original roster is retained for offline display; never written online.
  base: Record<string, unknown>;
  pendingSnapshot?: string;
}
export interface Change {
  id: string;
  date: string;
  role: DepartmentRole;
  before?: string[];
  after?: string[];
  remote?: string[];
  status: 'ready' | 'conflict' | 'already-applied';
}
export interface Review {
  id: string;
  month: string;
  revision: number;
  remote: RemoteRecord;
  changes: Change[];
  createdAt: string;
  canSync: boolean;
  blockedReason?: string;
}
export const clone = <T>(value: T): T => structuredClone(value);
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value;
export const equal = (a: unknown, b: unknown) =>
  JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
export function assertMonth(month: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 2000)
    throw new Error('Tháng không hợp lệ.');
}
export function assertCell(month: string, date: string, role: string, names?: unknown): void {
  assertMonth(month);
  const parsed = new Date(`${date}T12:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !date.startsWith(month + '-') ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date ||
    !roles.includes(role as DepartmentRole)
  )
    throw new Error('Ngày hoặc vai trò không hợp lệ.');
  if (
    names !== undefined &&
    (!Array.isArray(names) ||
      names.length > 30 ||
      names.some((n) => typeof n !== 'string' || !n.trim() || n.length > 200) ||
      new Set(names).size !== names.length)
  )
    throw new Error('Danh sách bác sĩ không hợp lệ.');
}
export function cell(
  data: MonthData | null,
  date: string,
  role: DepartmentRole,
): string[] | undefined {
  return data?.departmentAssignments?.[date]?.[role];
}
export function setCell(data: MonthData, date: string, role: DepartmentRole, value?: string[]) {
  data.departmentAssignments ??= {};
  const day = (data.departmentAssignments[date] ??= {});
  if (value === undefined) delete day[role];
  else day[role] = clone(value);
  if (!Object.keys(day).length) delete data.departmentAssignments[date];
  if (!Object.keys(data.departmentAssignments).length) delete data.departmentAssignments;
}
export function changesFor(draft: Draft, remote: RemoteRecord = draft.baseline): Change[] {
  const dates = new Set([
    ...Object.keys(draft.baseline.data?.departmentAssignments ?? {}),
    ...Object.keys(draft.working.departmentAssignments ?? {}),
  ]);
  const result: Change[] = [];
  for (const date of [...dates].sort())
    for (const role of roles) {
      const before = cell(draft.baseline.data, date, role),
        after = cell(draft.working, date, role);
      if (equal(before, after)) continue;
      assertCell(draft.month, date, role, after);
      const current = cell(remote.data, date, role);
      result.push({
        id: `${date}/${role}`,
        date,
        role,
        before,
        after,
        remote: current,
        status: equal(current, after)
          ? 'already-applied'
          : equal(current, before)
            ? 'ready'
            : 'conflict',
      });
    }
  return result;
}
export function mergedSelection(remote: RemoteRecord, changes: Change[]): MonthData {
  const merged = clone(remote.data ?? {});
  for (const change of changes) {
    if (change.status === 'conflict')
      throw new Error('Có xung đột. Giữ bản online hoặc sửa lại nháp rồi so sánh lại.');
    setCell(merged, change.date, change.role, change.after);
  }
  return merged;
}
// Retain every unselected local change, including conflicts. Refresh all untouched leaves.
export function rebaseDraft(draft: Draft, remote: RemoteRecord, acceptedIds: string[]): Draft {
  const remaining = changesFor(draft).filter((c) => !acceptedIds.includes(c.id));
  const next = clone(draft);
  next.baseline = clone(remote);
  next.working = clone(remote.data ?? {});
  for (const change of remaining) {
    setCell(next.working, change.date, change.role, change.after);
    // Preserve the old ancestor for unselected leaves; otherwise a conflicting
    // remote edit could silently become an accepted ancestor after a partial sync.
    next.baseline.data ??= {};
    setCell(next.baseline.data, change.date, change.role, change.before);
  }
  delete next.pendingSnapshot;
  return next;
}
export function vietnamMonth(now = new Date()): string {
  const local = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const y = Number(local.find((p) => p.type === 'year')?.value);
  const m = Number(local.find((p) => p.type === 'month')?.value);
  return `${y}-${String(m).padStart(2, '0')}`;
}
export function upcomingMonth(now = new Date()): string {
  const current = vietnamMonth(now);
  const y = Number(current.slice(0, 4)),
    m = Number(current.slice(5));
  return `${y + (m === 12 ? 1 : 0)}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
}
