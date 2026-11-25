import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  DepartmentAssignments,
  Doctor,
  HolidayScheduleData,
  HolidayTourPeriod,
  ScheduleSnapshotEntry,
  Tour,
  RotationConfig,
  RotationRoster,
  RotationVersion,
} from '../types';
import { canonicalJson } from '../utils/rotation';
import { runRecoverableScheduleSave } from '../utils/scheduleSaveRecovery';

const BASE_FILENAME = 'schedule_base.json';
const BASE_ID = 'default';
const EDITOR_EMAIL_STORAGE_KEY = 'schedule-editor-email';
const EDITOR_EMAIL_VERIFY_TIMEOUT_MS = 8000;

let editorEmail = '';
sessionStorage.removeItem(EDITOR_EMAIL_STORAGE_KEY);

export interface ScheduleBaseStorageData {
  rotationConfig?: RotationConfig;
  doctors?: Doctor[];
  tours?: Tour[];
  tourOrder?: string[];
  showPkdv?: boolean;
  showAddDoctorShortcut?: boolean;
  rotationStartDate?: string | null;
  holidaySchedule?: HolidayScheduleData;
  lastSaved?: string | null;
}

export interface ScheduleMonthStorageData {
  tourOverrides?: Record<string, string>;
  doctorOverrides?: Record<string, string[]>;
  scheduleSnapshots?: Record<string, ScheduleSnapshotEntry>;
  departmentAssignments?: Record<string, Partial<DepartmentAssignments>>;
  holidaySchedule?: HolidayScheduleData;
}

export interface ScheduleStorageRecord<T> {
  data: T | null;
  updatedAt: string | null;
}

export class ScheduleConflictError extends Error {
  constructor() {
    super('schedule_conflict');
    this.name = 'ScheduleConflictError';
  }
}

const monthFromFilename = (filename: string): string => {
  const match = filename.match(/^schedule_(\d{4})_(\d{2})\.json$/);
  if (!match) {
    throw new Error(`Invalid schedule month filename: ${filename}`);
  }
  return `${match[1]}-${match[2]}`;
};

const filenameFromMonth = (month: string): string => {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid schedule month: ${month}`);
  }
  return `schedule_${match[1]}_${match[2]}.json`;
};

const isScheduleConflictError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: string; message?: string };
  return value.code === '40001' || value.message === 'schedule_conflict';
};

const throwStorageError = (error: unknown): never => {
  if (isScheduleConflictError(error)) {
    throw new ScheduleConflictError();
  }
  throw error;
};

export class ScheduleEditorVerificationTimeoutError extends Error {
  constructor() {
    super('schedule_editor_verification_timeout');
    this.name = 'ScheduleEditorVerificationTimeoutError';
  }
}

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number,
  createTimeoutError: () => Error,
): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(createTimeoutError()), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

export const setScheduleEditorEmail = (email: string): void => {
  editorEmail = email.trim();
};

export const clearScheduleEditorEmail = (): void => {
  editorEmail = '';
  sessionStorage.removeItem(EDITOR_EMAIL_STORAGE_KEY);
};

export const verifyScheduleEditorEmail = async (email: string): Promise<boolean> => {
  if (!supabase) return true;

  const { data, error } = await withTimeout(
    Promise.resolve(
      supabase.rpc('is_schedule_editor', {
        input_email: email.trim(),
      }),
    ),
    EDITOR_EMAIL_VERIFY_TIMEOUT_MS,
    () => new ScheduleEditorVerificationTimeoutError(),
  );

  if (error) throw error;
  return data === true;
};

const fetchLocalJson = async <T>(filename: string): Promise<T | null> => {
  const res = await fetch(`/api/storage/${filename}`);
  if (!res.ok) return null;
  return (await res.json()) as T;
};

const saveLocalJson = async (filename: string, data: unknown): Promise<void> => {
  const res = await fetch(`/api/storage/${filename}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data, null, 2),
  });
  if (!res.ok) {
    throw new Error(`Could not save ${filename}`);
  }
};

// --- localStorage cache helpers (stale-while-revalidate) ---
const CACHE_PREFIX = 'schedule_cache_';

const getCachedData = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const setCachedData = (key: string, data: unknown): void => {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // localStorage full or unavailable — silently ignore
  }
};

export const loadBaseScheduleData = async (): Promise<
  ScheduleStorageRecord<ScheduleBaseStorageData>
> => {
  if (!supabase) {
    return {
      data: await fetchLocalJson<ScheduleBaseStorageData>(BASE_FILENAME),
      updatedAt: null,
    };
  }

  const { data, error } = await supabase
    .from('schedule_base')
    .select('data, updated_at')
    .eq('id', BASE_ID)
    .maybeSingle();

  if (error) throw error;

  const result: ScheduleStorageRecord<ScheduleBaseStorageData> = {
    data: (data?.data as ScheduleBaseStorageData | undefined) ?? null,
    updatedAt: (data?.updated_at as string | undefined) ?? null,
  };

  // Cache for stale-while-revalidate on next visit
  if (result.data) setCachedData('base', result);
  return result;
};

/** Load cached base data synchronously (instant, possibly stale) */
export const loadCachedBaseData = (): ScheduleStorageRecord<ScheduleBaseStorageData> | null => {
  return getCachedData<ScheduleStorageRecord<ScheduleBaseStorageData>>('base');
};

export const saveBaseScheduleData = async (
  data: ScheduleBaseStorageData,
  expectedUpdatedAt: string | null,
): Promise<string | null> => {
  const client = supabase;
  if (!client) {
    await saveLocalJson(BASE_FILENAME, data);
    return null;
  }

  if (!editorEmail) {
    throw new Error('Missing editor email');
  }

  try {
    return await runRecoverableScheduleSave({
      execute: () =>
        client.rpc('save_schedule_base_if_current_by_email', {
          input_email: editorEmail,
          input_data: data,
          expected_updated_at: expectedUpdatedAt,
        }),
      loadSavedRecord: loadBaseScheduleData,
      intendedData: data,
      isConflictError: isScheduleConflictError,
    });
  } catch (error) {
    return throwStorageError(error);
  }
};

export const loadMonthScheduleData = async (
  filename: string,
): Promise<ScheduleStorageRecord<ScheduleMonthStorageData>> => {
  if (!supabase) {
    return {
      data: await fetchLocalJson<ScheduleMonthStorageData>(filename),
      updatedAt: null,
    };
  }

  const month = monthFromFilename(filename);
  const { data, error } = await supabase
    .from('schedule_months')
    .select('data, updated_at')
    .eq('month', month)
    .maybeSingle();

  if (error) throw error;

  const result: ScheduleStorageRecord<ScheduleMonthStorageData> = {
    data: (data?.data as ScheduleMonthStorageData | undefined) ?? null,
    updatedAt: (data?.updated_at as string | undefined) ?? null,
  };

  // Cache for stale-while-revalidate
  if (result.data) setCachedData(`month_${filename}`, result);
  return result;
};

/** Load cached month data synchronously (instant, possibly stale) */
export const loadCachedMonthData = (
  filename: string,
): ScheduleStorageRecord<ScheduleMonthStorageData> | null => {
  return getCachedData<ScheduleStorageRecord<ScheduleMonthStorageData>>(`month_${filename}`);
};

export const saveMonthScheduleData = async (
  filename: string,
  data: ScheduleMonthStorageData,
  expectedUpdatedAt: string | null,
): Promise<string | null> => {
  const client = supabase;
  if (!client) {
    await saveLocalJson(filename, data);
    return null;
  }

  if (!editorEmail) {
    throw new Error('Missing editor email');
  }

  const month = monthFromFilename(filename);
  try {
    return await runRecoverableScheduleSave({
      execute: () =>
        client.rpc('save_schedule_month_if_current_by_email', {
          input_email: editorEmail,
          input_month: month,
          input_data: data,
          expected_updated_at: expectedUpdatedAt,
        }),
      loadSavedRecord: () => loadMonthScheduleData(filename),
      intendedData: data,
      isConflictError: isScheduleConflictError,
    });
  } catch (error) {
    return throwStorageError(error);
  }
};

interface ScheduleChangeHandlers {
  currentMonthFilename: string;
  onBaseChange: (record: ScheduleStorageRecord<ScheduleBaseStorageData>) => void;
  onMonthChange: (
    filename: string,
    record: ScheduleStorageRecord<ScheduleMonthStorageData>,
  ) => void;
}

export const subscribeToScheduleChanges = ({
  currentMonthFilename,
  onBaseChange,
  onMonthChange,
}: ScheduleChangeHandlers): RealtimeChannel | null => {
  if (!supabase) return null;

  const currentMonth = monthFromFilename(currentMonthFilename);

  return supabase
    .channel(`schedule-sync:${currentMonth}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'schedule_base',
        filter: `id=eq.${BASE_ID}`,
      },
      (payload) => {
        const row = payload.new as { data?: ScheduleBaseStorageData; updated_at?: string } | null;
        if (!row) return;
        onBaseChange({
          data: row.data ?? null,
          updatedAt: row.updated_at ?? null,
        });
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'schedule_months',
        filter: `month=eq.${currentMonth}`,
      },
      (payload) => {
        const row = payload.new as {
          month?: string;
          data?: ScheduleMonthStorageData;
          updated_at?: string;
        } | null;
        if (!row?.month) return;
        onMonthChange(filenameFromMonth(row.month), {
          data: row.data ?? null,
          updatedAt: row.updated_at ?? null,
        });
      },
    )
    .subscribe();
};

export const appendRotationVersion = async (
  baseline: RotationRoster,
  version: RotationVersion,
  expectedBase: string | null,
  expectedMonths: Record<string, string | null>,
): Promise<ScheduleStorageRecord<ScheduleBaseStorageData>> => {
  if (!supabase)
    throw new Error('Cấu hình có phiên bản cần kết nối máy chủ; chưa có dữ liệu nào được ghi.');
  if (!editorEmail) throw new Error('Missing editor email');
  const { error } = await supabase.rpc('append_rotation_version_by_email', {
    input_email: editorEmail,
    input_baseline: baseline,
    input_version: version,
    expected_updated_at: expectedBase,
    input_expected_months: expectedMonths,
  });
  const record = await loadBaseScheduleData();
  // A lost response may follow a committed transaction. An identical event ID is
  // the only accepted success; never retry POST blindly.
  const persisted = record.data?.rotationConfig?.versions.find((v) => v.id === version.id);
  if (
    !persisted ||
    canonicalJson({ ...persisted, createdAt: version.createdAt, createdBy: version.createdBy }) !==
      canonicalJson(version)
  ) {
    if (error) throwStorageError(error);
    throw new Error('Chưa xác nhận được phiên bản đã lưu. Hãy tải lại và xem lịch sử.');
  }
  return record;
};

export const saveHolidayPeriods = async (
  periods: HolidayTourPeriod[],
  expectedBase: string | null,
): Promise<ScheduleStorageRecord<ScheduleBaseStorageData>> => {
  if (!supabase) {
    const current = (await fetchLocalJson<ScheduleBaseStorageData>(BASE_FILENAME)) ?? {};
    const currentConfig: RotationConfig = current.rotationConfig ?? {
      baseline: {
        doctors: current.doctors ?? [],
        tours: current.tours ?? [],
        tourOrder: current.tourOrder ?? [],
        rotationStartDate: current.rotationStartDate ?? null,
        holidaySchedule: current.holidaySchedule ?? {
          startDate: null,
          endDate: null,
          doctorOverrides: {},
        },
      },
      versions: [],
    };
    const nextData: ScheduleBaseStorageData = {
      ...current,
      rotationConfig: {
        ...currentConfig,
        holidayPeriods: periods,
      },
      lastSaved: new Date().toISOString(),
    };
    await saveLocalJson(BASE_FILENAME, nextData);
    return { data: nextData, updatedAt: null };
  }

  if (!editorEmail) throw new Error('Missing editor email');

  const { error } = await supabase.rpc('save_holiday_periods_by_email', {
    input_email: editorEmail,
    input_periods: periods,
    expected_updated_at: expectedBase,
  });

  const record = await loadBaseScheduleData();
  const persisted = record.data?.rotationConfig?.holidayPeriods ?? [];
  if (canonicalJson(persisted) !== canonicalJson(periods)) {
    if (error) throwStorageError(error);
    throw new Error('Chưa xác nhận được danh sách kỳ trực lễ đã lưu. Hãy tải lại trang.');
  }
  return record;
};
