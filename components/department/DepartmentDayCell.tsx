import React from 'react';
import { CalendarDay, DepartmentRole, DepartmentAssignments } from '../../types';
import { START_DATE } from '../../constants';
import { PlusIcon } from '../icons/PlusIcon';
import { FatigueAlertIcon } from '../icons/FatigueAlertIcon';

// Helper to get date string in YYYY-MM-DD format using local time components
const getDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

interface RoleAssignmentProps {
  role: DepartmentRole;
  label: string;
  assignments: Partial<DepartmentAssignments> | undefined;
  onEdit: (e: React.MouseEvent) => void;
  variant?: 'grid' | 'list';
  showLabel?: boolean;
  colorTheme?: 'emerald' | 'sky' | 'violet' | 'blue';
  onCallDoctors?: string[];
  focusedDoctor?: string | null;
  onToggleDoctor?: (doctorName: string) => void;
  canEdit?: boolean;
}

const themeClasses = {
  emerald: {
    pill: 'text-emerald-950 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-600/50 hover:bg-emerald-200 dark:hover:bg-emerald-900/80',
    icon: 'text-emerald-700 dark:text-emerald-400',
  },
  sky: {
    pill: 'text-sky-950 dark:text-sky-200 bg-sky-100 dark:bg-sky-950/80 border border-sky-300 dark:border-sky-600/50 hover:bg-sky-200 dark:hover:bg-sky-900/80',
    icon: 'text-sky-700 dark:text-sky-400',
  },
  violet: {
    pill: 'text-violet-950 dark:text-violet-200 bg-violet-100 dark:bg-violet-950/80 border border-violet-300 dark:border-violet-600/50 hover:bg-violet-200 dark:hover:bg-violet-900/80',
    icon: 'text-violet-700 dark:text-violet-400',
  },
  blue: {
    pill: 'text-blue-950 dark:text-blue-200 bg-blue-100 dark:bg-blue-950/80 border border-blue-300 dark:border-blue-600/50 hover:bg-blue-200 dark:hover:bg-blue-900/80',
    icon: 'text-blue-700 dark:text-blue-400',
  },
};

export const RoleAssignment: React.FC<RoleAssignmentProps> = ({
  role,
  label,
  assignments,
  onEdit,
  variant = 'grid',
  showLabel = true,
  colorTheme = 'blue',
  onCallDoctors,
  focusedDoctor,
  onToggleDoctor,
  canEdit = true,
}) => {
  const doctors = assignments?.[role] || [];
  const isList = variant === 'list';
  const theme = themeClasses[colorTheme];

  return (
    <div
      className={`group flex ${isList ? 'min-h-[24px] items-center' : 'min-h-[34px] items-center'} dc-role`}
      data-role={role}
    >
      {showLabel && (
        <span className={`dc-role-label shrink-0 ${isList ? 'mr-2' : 'w-14'}`}>{label}</span>
      )}
      <div className="flex min-w-0 flex-grow flex-wrap items-center gap-1">
        {doctors.length > 0 ? (
          doctors.map((doc) => {
            const isDocOnCall = onCallDoctors?.some(
              (d) => d.trim().toLowerCase() === doc.trim().toLowerCase(),
            );
            return (
              <span
                key={doc}
                onClick={canEdit ? onEdit : () => onToggleDoctor?.(doc)}
                data-doctor-focused={focusedDoctor === doc ? 'true' : undefined}
                title={isDocOnCall ? `${doc} (Trùng trực chính hôm nay)` : doc}
                className={`tc-name font-medium px-1.5 py-0.5 rounded-md text-xs cursor-pointer transition-all-app ${theme.pill} ${
                  isDocOnCall ? 'ring-1 ring-rose-500 font-semibold' : ''
                }`}
              >
                {doc}
                {isDocOnCall && (
                  <span className="ml-1 text-rose-500 font-bold text-[10px]">⚠️</span>
                )}
              </span>
            );
          })
        ) : (
          <span className="text-slate-400 dark:text-slate-500 italic text-xs">Chưa có</span>
        )}
        {canEdit && (
          <button
            onClick={onEdit}
            className="sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity ml-1 p-1 rounded-md bg-slate-100 sm:bg-transparent dark:bg-slate-700 sm:dark:bg-transparent hover:bg-slate-200 dark:hover:bg-slate-600"
            aria-label={`Thêm bác sĩ ${label}`}
          >
            <PlusIcon className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${theme.icon}`} />
          </button>
        )}
      </div>
    </div>
  );
};

interface DepartmentDayCellProps {
  day: CalendarDay;
  assignments: Partial<DepartmentAssignments> | undefined;
  onCallDoctors: string[] | undefined;
  showPkdv: boolean;
  onOpenEditor: (e: React.MouseEvent, date: Date, role: DepartmentRole) => void;
  isHoliday?: boolean;
  variant?: 'grid' | 'list';
  viewMode?: 'default' | 'card';
  hoveredDoctor?: string | null;
  onHoverDoctor?: (doctorName: string | null) => void;
  onToggleDoctor?: (doctorName: string) => void;
  tourName?: string;
  tourColor?: number;
  canEdit?: boolean;
}

const DepartmentDayCell: React.FC<DepartmentDayCellProps> = ({
  day,
  assignments,
  onCallDoctors,
  showPkdv,
  onOpenEditor,
  isHoliday = false,
  variant = 'grid',
  viewMode = 'card',
  hoveredDoctor = null,
  onHoverDoctor = () => {},
  onToggleDoctor = () => {},
  tourName,
  tourColor,
  canEdit = true,
}) => {
  const isBeforeStartDate = day.date.getTime() < START_DATE.getTime();

  const isDoctorActiveHere =
    hoveredDoctor &&
    ((onCallDoctors && onCallDoctors.includes(hoveredDoctor)) ||
      (assignments?.ungTruc && assignments.ungTruc.includes(hoveredDoctor)) ||
      (assignments?.pkdk && assignments.pkdk.includes(hoveredDoctor)) ||
      (assignments?.pkdv && assignments.pkdv.includes(hoveredDoctor)));

  const getDoctorHighlightClass = (doc: string, currentClasses: string) => {
    if (!hoveredDoctor) return currentClasses;
    if (hoveredDoctor === doc) {
      return 'bg-blue-600 text-white dark:bg-blue-500 border-blue-600 shadow-md transition-all duration-200 ring-2 ring-blue-500/30';
    }
    return 'opacity-20 transition-opacity duration-200 pointer-events-none';
  };
  const isList = variant === 'list';
  const formattedDate = day.date.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (isList && (!day.isCurrentMonth || isBeforeStartDate)) {
    return null;
  }

  if (isList) {
    return (
      <article
        className={`
          rounded-2xl border bg-white p-4 shadow-sm transition-all-app dark:bg-slate-800
          ${day.isWeekend ? 'border-indigo-100 bg-indigo-50/50 dark:border-indigo-900/50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-slate-700'}
          ${day.isToday ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900' : ''}
          ${isHoliday ? 'ring-2 ring-rose-400 ring-offset-2 dark:ring-offset-slate-900' : ''}
        `}
        id={`department-day-${getDateString(day.date)}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-bold capitalize text-slate-800 dark:text-slate-100">
                {formattedDate}
              </h3>
              {day.isToday && (
                <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-indigo-500">
                  Hôm nay
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {day.isWeekend && (
                <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                  Cuối tuần
                </span>
              )}
              {isHoliday && (
                <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-900/50 dark:text-rose-200">
                  Lễ
                </span>
              )}
            </div>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
            {day.date.getDate()}
          </span>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          {onCallDoctors && (
            <section>
              <h4 className="mb-2 font-bold text-slate-600 dark:text-slate-300">Trực chính</h4>
              <div className="grid grid-cols-2 gap-2">
                {onCallDoctors.map((doctor, docIndex) => (
                  <div
                    key={docIndex}
                    onClick={() => onToggleDoctor(doctor)}
                    data-doctor-focused={hoveredDoctor === doctor ? 'true' : undefined}
                    className="dc-duty flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <span className="text-xs font-semibold text-slate-400">{docIndex + 1}</span>
                    <span className="truncate font-medium" title={doctor}>
                      {doctor}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!day.isWeekend && (
            <section>
              <h4 className="mb-2 font-bold text-slate-600 dark:text-slate-300">Hoạt động khoa</h4>
              <div className="space-y-2">
                <RoleAssignment
                  role="ungTruc"
                  label="Ứng trực"
                  assignments={assignments}
                  onEdit={(e) => onOpenEditor(e, day.date, 'ungTruc')}
                  variant="list"
                  onCallDoctors={onCallDoctors}
                  focusedDoctor={hoveredDoctor}
                  onToggleDoctor={onToggleDoctor}
                  canEdit={canEdit}
                />
                <RoleAssignment
                  role="pkdk"
                  label="PKĐK"
                  assignments={assignments}
                  onEdit={(e) => onOpenEditor(e, day.date, 'pkdk')}
                  variant="list"
                  onCallDoctors={onCallDoctors}
                  focusedDoctor={hoveredDoctor}
                  onToggleDoctor={onToggleDoctor}
                  canEdit={canEdit}
                />
                {showPkdv && (
                  <RoleAssignment
                    role="pkdv"
                    label="PKDV"
                    assignments={assignments}
                    onEdit={(e) => onOpenEditor(e, day.date, 'pkdv')}
                    variant="list"
                    onCallDoctors={onCallDoctors}
                    focusedDoctor={hoveredDoctor}
                    onToggleDoctor={onToggleDoctor}
                    canEdit={canEdit}
                  />
                )}
              </div>
            </section>
          )}
        </div>
      </article>
    );
  }

  if (viewMode === 'card') {
    const roleInfo: { role: DepartmentRole; label: string }[] = [
      { role: 'ungTruc', label: 'Ứng trực' },
      { role: 'pkdk', label: 'PKĐK' },
      ...(showPkdv ? [{ role: 'pkdv' as const, label: 'PKDV' }] : []),
    ];
    const hasDuty =
      day.isCurrentMonth &&
      !isBeforeStartDate &&
      Boolean(onCallDoctors && onCallDoctors.length > 0);
    const isTourMatch = Boolean(hoveredDoctor && onCallDoctors?.includes(hoveredDoctor));

    return (
      <div
        className={`tc-cell ${isHoliday ? 'is-holiday' : ''}`}
        data-tour-color={hasDuty ? tourColor : undefined}
        data-current-month={day.isCurrentMonth ? 'true' : 'false'}
        data-today={day.isToday ? 'true' : 'false'}
        data-doctor-active={day.isCurrentMonth && isDoctorActiveHere ? 'true' : 'false'}
        id={`department-day-${getDateString(day.date)}`}
      >
        <div className="tc-head">
          {isHoliday && <span className="tc-holiday">Lễ</span>}
          <span className="tc-date">{day.date.getDate()}</span>
        </div>

        {/* Trực chính: một dòng tên tua, bấm để xem đủ tên */}
        {hasDuty && onCallDoctors && (
          <details open={!tourName} className="department-oncall">
            <summary
              className={`tc-tour ${isTourMatch ? 'is-match' : ''}`}
              title={onCallDoctors.join(', ')}
            >
              Tua {tourName || onCallDoctors[0]}
            </summary>
            <div className="tc-names">
              {onCallDoctors.map((doc) => (
                <span
                  key={doc}
                  onClick={() => onToggleDoctor(doc)}
                  onMouseEnter={() => onHoverDoctor(doc)}
                  onMouseLeave={() => onHoverDoctor(null)}
                  data-doctor-focused={hoveredDoctor === doc ? 'true' : undefined}
                  className="tc-name cursor-pointer"
                >
                  {doc}
                </span>
              ))}
            </div>
          </details>
        )}

        {day.isCurrentMonth && isBeforeStartDate && <div className="tc-empty">Chưa bắt đầu</div>}

        {day.isCurrentMonth && !isBeforeStartDate && !day.isWeekend && (
          <div className="dc-roles">
            {roleInfo.map(({ role, label }) => {
              const docs = assignments?.[role] || [];
              // Người chỉ xem không cần thấy việc chưa phân công
              if (!canEdit && docs.length === 0) return null;
              return (
                <div key={role} className="group dc-role" data-role={role}>
                  <div className="dc-role-head">
                    <span className="dc-role-label">{label}</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => onOpenEditor(e, day.date, role)}
                        className="tc-action dc-add"
                        aria-label={`Thêm bác sĩ ${label}`}
                      >
                        <PlusIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="tc-names">
                    {docs.length > 0 ? (
                      docs.map((doc) => {
                        const isDocOnCall = onCallDoctors?.some(
                          (d) => d.trim().toLowerCase() === doc.trim().toLowerCase(),
                        );
                        return (
                          <span
                            key={doc}
                            onClick={(e) =>
                              canEdit ? onOpenEditor(e, day.date, role) : onToggleDoctor(doc)
                            }
                            onMouseEnter={() => onHoverDoctor(doc)}
                            onMouseLeave={() => onHoverDoctor(null)}
                            data-doctor-focused={hoveredDoctor === doc ? 'true' : undefined}
                            className="tc-name cursor-pointer"
                            title={isDocOnCall ? `${doc} (Trùng trực chính hôm nay)` : doc}
                          >
                            {doc}
                            {isDocOnCall && (
                              <span className="tc-warn dc-clash">
                                <FatigueAlertIcon className="h-3 w-3" />
                                Trùng trực
                              </span>
                            )}
                          </span>
                        );
                      })
                    ) : (
                      <span
                        onClick={(e) => onOpenEditor(e, day.date, role)}
                        className="dc-empty cursor-pointer"
                      >
                        Chưa có
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`
                relative p-2 rounded-lg border transition-all duration-200
                ${day.isCurrentMonth ? 'bg-white dark:bg-slate-800' : 'bg-slate-50 dark:bg-slate-900/50'}
                ${day.isWeekend && day.isCurrentMonth ? 'bg-indigo-50/70 dark:bg-indigo-900/20' : ''}
                ${day.isToday ? 'border-2 border-blue-500' : 'border-slate-200 dark:border-slate-700'}
                ${isHoliday ? 'ring-2 ring-rose-400 ring-offset-1' : ''}
                ${isDoctorActiveHere ? 'border-blue-400 dark:border-blue-500 shadow-md bg-blue-50/30 dark:bg-blue-950/15 z-10' : ''}
                ${hoveredDoctor && !isDoctorActiveHere ? 'opacity-40' : ''}
            `}
      id={`department-day-${getDateString(day.date)}`}
    >
      {/* Holiday indicator */}
      {isHoliday && (
        <span className="absolute top-1.5 left-1.5 text-xs px-1.5 py-0.5 bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-500/50 text-rose-950 dark:text-rose-200 rounded-full font-bold">
          🎊 Lễ
        </span>
      )}
      <span
        className={`
                absolute top-1.5 right-1.5 text-xs sm:text-sm font-bold transition-colors
                ${day.isCurrentMonth ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}
                ${day.isToday ? 'bg-blue-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-extrabold shadow-xs dark:bg-blue-500' : ''}
            `}
      >
        {day.date.getDate()}
      </span>

      <div className="mt-6 text-xs sm:text-sm">
        {day.isCurrentMonth && !isBeforeStartDate ? (
          <>
            {onCallDoctors && (
              <div>
                <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1">Trực chính</h5>
                <ul className="space-y-0.5 text-slate-900 dark:text-slate-100 pl-2 font-medium">
                  {onCallDoctors.map((doctor, docIndex) => (
                    <li
                      key={docIndex}
                      onMouseEnter={() => onHoverDoctor(doctor)}
                      onMouseLeave={() => onHoverDoctor(null)}
                      className={`truncate cursor-pointer transition-all duration-200 ${getDoctorHighlightClass(doctor, 'text-slate-600 dark:text-slate-400')}`}
                      title={doctor}
                    >
                      <span className="font-medium text-slate-400 dark:text-slate-500">
                        {docIndex + 1}.
                      </span>{' '}
                      {doctor}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : day.isCurrentMonth && isBeforeStartDate ? (
          <div className="text-slate-400 dark:text-slate-500 text-center mt-4">Chưa có lịch</div>
        ) : null}
      </div>
    </div>
  );
};

export default DepartmentDayCell;
