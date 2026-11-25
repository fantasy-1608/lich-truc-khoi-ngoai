export interface Doctor {
  id: string;
  name: string;
  isCtch: boolean; // Thuộc khoa Chấn thương chỉnh hình
}

export interface Tour {
  id: string;
  doctorIds: string[];
  name?: string;
}

export interface RotationRoster {
  doctors: Doctor[];
  tours: Tour[];
  tourOrder: string[];
  rotationStartDate: string | null;
  holidaySchedule: HolidayScheduleData;
}

export interface RotationVersion {
  id: string;
  effectiveDate: string;
  kind: 'swap' | 'members';
  roster: RotationRoster;
  pivotTourId?: string;
  partnerTourId?: string;
  exceptionReason?: string;
  createdAt: string;
  createdBy: string;
  cycleMonth: string;
}

export interface HolidayTourPeriod {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate: string; // YYYY-MM-DD (inclusive)
  tourName: string; // e.g. "Tua Tết"
  doctors: string[]; // 1..6 doctor names (existing or brand-new)
  insertionIndex: number; // 0..4 relative to active 4-tour cycle
  createdAt?: string;
  createdBy?: string;
}

export interface RotationConfig {
  baselineEffectiveDate?: string;
  baseline: RotationRoster;
  versions: RotationVersion[];
  holidayPeriods?: HolidayTourPeriod[];
}

export enum View {
  SCHEDULE = 'schedule',
  DEPARTMENT_SCHEDULE = 'department_schedule',
  HOLIDAY_SCHEDULE = 'holiday_schedule',
  SETTINGS = 'settings',
}

export type DepartmentRole = 'ungTruc' | 'pkdk' | 'pkdv';

export interface DepartmentAssignments {
  ungTruc: string[];
  pkdk: string[];
  pkdv: string[];
}

export interface CalendarDay {
  date: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

export interface ScheduleCalendarDay extends CalendarDay {
  doctors: string[] | undefined;
  tourName: string | undefined;
  isModified: boolean;
  postDutyWarningDoctors: string[];
  fatigueWarningDoctors: string[];
}

export interface ScheduleSnapshotEntry {
  doctors: string[];
  tourId?: string;
  tourName?: string;
}

export type ShiftRequestType = 'off' | 'swap' | 'note';
export type ShiftRequestStatus = 'pending' | 'in_review' | 'resolved' | 'rejected';

export interface ShiftRequest {
  id: string;
  date: string; // YYYY-MM-DD
  requestType: ShiftRequestType;
  requesterDoctorName: string;
  targetDate?: string | null; // YYYY-MM-DD
  targetDoctorName?: string | null;
  message: string;
  contact?: string | null;
  status: ShiftRequestStatus;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface ShiftRequestCount {
  date: string;
  pendingCount: number;
}

export interface ShiftRequestDraft {
  date: string;
  requestType: ShiftRequestType;
  requesterDoctorName: string;
  targetDate?: string | null;
  targetDoctorName?: string | null;
  message: string;
  contact?: string | null;
}

export interface HolidayCalendarDay extends CalendarDay {
  doctors: string[];
  originalDoctors: string[]; // Từ lịch khối ngoại
  isModified: boolean;
}

export interface SelectedDoctor {
  date: Date;
  doctorIndex: number;
  doctorName: string;
}

export interface ResetPopoverState {
  date: Date;
  target: HTMLElement;
}

// Holiday Schedule Data
export interface HolidayScheduleData {
  startDate: string | null; // "2025-01-28"
  endDate: string | null; // "2025-02-02"
  holidayTourId?: string; // ID of the tour used for holiday rotation (5th tour)
  holidayInsertionIndex?: number; // Index to insert the holiday tour (0 to tourOrder.length)
  doctorOverrides: Record<string, string[]>; // Max 6 doctors per day
}

// Interface for importing/exporting data
export interface ImportData {
  rotationConfig?: RotationConfig;
  doctors?: Doctor[];
  tours?: Tour[];
  tourOrder?: string[];
  tourOverrides?: Record<string, string>;
  doctorOverrides?: Record<string, string[]>;
  scheduleSnapshots?: Record<string, ScheduleSnapshotEntry>;
  showPkdv?: boolean;
  showAddDoctorShortcut?: boolean;
  departmentAssignments?: Record<string, Partial<DepartmentAssignments>>;
  holidaySchedule?: HolidayScheduleData;
}
