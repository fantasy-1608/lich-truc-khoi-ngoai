import React, { useState, useCallback, useMemo } from 'react';
import { HolidayScheduleData, HolidayTourPeriod, Doctor, Tour, RotationConfig } from '../../types';
import { useHolidayCalendarGrid } from '../../hooks/useHolidayCalendarGrid';
import { RefreshIcon } from '../icons/RefreshIcon';
import { XIcon } from '../icons/XIcon';
import { CalendarIcon } from '../icons/CalendarIcon';
import { DownloadIcon } from '../icons/DownloadIcon';
import { exportHolidayToPDF } from '../../utils/export';
import {
  RotationMonthData,
  earliestRotationDate,
  previewHolidayPeriod,
  rosterAt,
  tourLabel,
  validDate,
  validateHolidayPeriods,
} from '../../utils/rotation';

const parseLocalDateString = (dateString: string): Date => {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const getDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDateShort = (dateStr: string): string => {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
};

const generatePeriodId = () =>
  `holiday-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

interface HolidayScheduleViewProps {
  holidaySchedule: HolidayScheduleData;
  allDoctors: Doctor[];
  tours: Tour[];
  getDoctorsForDate: (date: Date) => string[] | undefined;
  onSetHolidayPeriod: (startDate: string | null, endDate: string | null) => void;
  onSetHolidayTour: (tourId: string | undefined) => void;
  onSetHolidayInsertionIndex: (index: number) => void;
  onUpdateHolidayDoctors: (dateStr: string, doctors: string[]) => void;
  onResetHolidayDay: (dateStr: string) => void;
  rotationConfig?: RotationConfig;
  holidayPeriods?: HolidayTourPeriod[];
  onSaveHolidayPeriods?: (periods: HolidayTourPeriod[]) => Promise<void>;
  monthData?: RotationMonthData;
  canEdit?: boolean;
}

const HolidayScheduleView: React.FC<HolidayScheduleViewProps> = ({
  holidaySchedule,
  allDoctors,
  tours,
  getDoctorsForDate,
  onUpdateHolidayDoctors,
  onResetHolidayDay,
  rotationConfig,
  holidayPeriods = [],
  onSaveHolidayPeriods,
  monthData,
  canEdit = true,
}) => {
  const minEditableDate = useMemo(() => earliestRotationDate(), []);
  const sortedPeriods = useMemo(
    () => [...holidayPeriods].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [holidayPeriods],
  );

  const fallbackConfig: RotationConfig = useMemo(
    () =>
      rotationConfig ?? {
        baseline: {
          doctors: allDoctors,
          tours,
          tourOrder: tours.map((t) => t.id),
          rotationStartDate: null,
          holidaySchedule,
        },
        versions: [],
        holidayPeriods: sortedPeriods,
      },
    [rotationConfig, allDoctors, tours, holidaySchedule, sortedPeriods],
  );

  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(
    () => sortedPeriods.at(-1)?.id ?? null,
  );
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(() => sortedPeriods.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [draftName, setDraftName] = useState('Tết Nguyên Đán');
  const [draftTourName, setDraftTourName] = useState('Tua Tết');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftEndDate, setDraftEndDate] = useState('');
  const [draftInsertionIndex, setDraftInsertionIndex] = useState<number>(
    holidaySchedule.holidayInsertionIndex ?? 0,
  );
  const [draftDoctors, setDraftDoctors] = useState<string[]>([]);
  const [newDoctorInput, setNewDoctorInput] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const selectedPeriod = useMemo(
    () => sortedPeriods.find((p) => p.id === selectedPeriodId) ?? sortedPeriods.at(-1) ?? null,
    [sortedPeriods, selectedPeriodId],
  );
  const activeSelectedPeriodId = selectedPeriod?.id ?? null;

  const effectiveGridSchedule: HolidayScheduleData = useMemo(() => {
    if (selectedPeriod) {
      return {
        ...holidaySchedule,
        startDate: selectedPeriod.startDate,
        endDate: selectedPeriod.endDate,
      };
    }
    return holidaySchedule;
  }, [holidaySchedule, selectedPeriod]);

  const calendarGrid = useHolidayCalendarGrid(effectiveGridSchedule, getDoctorsForDate);

  const activeRosterAtStart = useMemo(() => {
    const targetDate = validDate(draftStartDate) ? draftStartDate : minEditableDate;
    return rosterAt(fallbackConfig, targetDate);
  }, [fallbackConfig, draftStartDate, minEditableDate]);

  const openNewPeriodForm = useCallback(() => {
    setEditingId(null);
    setDraftName('Tết Nguyên Đán');
    setDraftTourName('Tua Tết');
    setDraftStartDate('');
    setDraftEndDate('');
    setDraftInsertionIndex(0);
    setDraftDoctors([]);
    setNewDoctorInput('');
    setFormError(null);
    setFormSuccess(null);
    setIsEditorOpen(true);
  }, []);

  const openEditPeriodForm = useCallback((period: HolidayTourPeriod) => {
    setEditingId(period.id);
    setDraftName(period.name);
    setDraftTourName(period.tourName);
    setDraftStartDate(period.startDate);
    setDraftEndDate(period.endDate);
    setDraftInsertionIndex(period.insertionIndex);
    setDraftDoctors([...period.doctors]);
    setNewDoctorInput('');
    setFormError(null);
    setFormSuccess(null);
    setIsEditorOpen(true);
  }, []);

  const handleAddDraftDoctor = useCallback((rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setDraftDoctors((prev) => {
      if (prev.length >= 6) return prev;
      const normalizedNew = trimmed.toLocaleLowerCase('vi-VN');
      if (prev.some((d) => d.trim().toLocaleLowerCase('vi-VN') === normalizedNew)) {
        return prev;
      }
      return [...prev, trimmed];
    });
    setFormError(null);
  }, []);

  const handleRemoveDraftDoctor = useCallback((index: number) => {
    setDraftDoctors((prev) => prev.filter((_, idx) => idx !== index));
    setFormError(null);
  }, []);

  const previewResult = useMemo(() => {
    if (
      !validDate(draftStartDate) ||
      !validDate(draftEndDate) ||
      draftStartDate > draftEndDate ||
      draftDoctors.length === 0
    ) {
      return { preview: null, error: null as string | null };
    }

    const draftPeriod: HolidayTourPeriod = {
      id: editingId ?? 'draft-preview',
      name: draftName.trim() || 'Kỳ Lễ / Tết',
      startDate: draftStartDate,
      endDate: draftEndDate,
      tourName: draftTourName.trim() || 'Tua Tết',
      doctors: draftDoctors,
      insertionIndex: draftInsertionIndex,
    };

    const nextList = editingId
      ? sortedPeriods.map((p) => (p.id === editingId ? draftPeriod : p))
      : [...sortedPeriods, draftPeriod];

    try {
      const normalizedList = validateHolidayPeriods(nextList, sortedPeriods, minEditableDate);
      const target = normalizedList.find((p) => p.id === draftPeriod.id) ?? draftPeriod;
      const preview = previewHolidayPeriod(fallbackConfig, normalizedList, target, monthData ?? {});
      return { preview, error: null as string | null };
    } catch (err) {
      return {
        preview: null,
        error: err instanceof Error ? err.message : 'Dữ liệu kỳ lễ chưa hợp lệ.',
      };
    }
  }, [
    draftStartDate,
    draftEndDate,
    draftDoctors,
    draftName,
    draftTourName,
    draftInsertionIndex,
    editingId,
    sortedPeriods,
    minEditableDate,
    fallbackConfig,
    monthData,
  ]);

  const handleSavePeriod = useCallback(async () => {
    if (!canEdit || !onSaveHolidayPeriods) return;
    setFormError(null);
    setFormSuccess(null);

    const periodId = editingId ?? generatePeriodId();
    const nextPeriod: HolidayTourPeriod = {
      id: periodId,
      name: draftName.trim(),
      startDate: draftStartDate,
      endDate: draftEndDate,
      tourName: draftTourName.trim(),
      doctors: draftDoctors,
      insertionIndex: draftInsertionIndex,
    };

    const candidateList = editingId
      ? sortedPeriods.map((p) => (p.id === editingId ? nextPeriod : p))
      : [...sortedPeriods, nextPeriod];

    try {
      const validated = validateHolidayPeriods(candidateList, sortedPeriods, minEditableDate);
      setIsSaving(true);
      await onSaveHolidayPeriods(validated);
      setSelectedPeriodId(periodId);
      setEditingId(null);
      setIsEditorOpen(false);
      setFormSuccess('Đã lưu kỳ chèn tua lễ và nối nhịp xoay tua tự động.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu kỳ trực lễ.');
    } finally {
      setIsSaving(false);
    }
  }, [
    canEdit,
    onSaveHolidayPeriods,
    editingId,
    draftName,
    draftStartDate,
    draftEndDate,
    draftTourName,
    draftDoctors,
    draftInsertionIndex,
    sortedPeriods,
    minEditableDate,
  ]);

  const handleDeletePeriod = useCallback(
    async (period: HolidayTourPeriod) => {
      if (!canEdit || !onSaveHolidayPeriods) return;
      if (
        !window.confirm(
          `Xóa kỳ "${period.name}" (${formatDateShort(period.startDate)} → ${formatDateShort(period.endDate)})?`,
        )
      ) {
        return;
      }
      setFormError(null);
      setFormSuccess(null);
      try {
        setIsSaving(true);
        const remaining = sortedPeriods.filter((p) => p.id !== period.id);
        await onSaveHolidayPeriods(remaining);
        if (selectedPeriodId === period.id) {
          setSelectedPeriodId(remaining.at(-1)?.id ?? null);
        }
        if (editingId === period.id) {
          setEditingId(null);
          setIsEditorOpen(false);
        }
        setFormSuccess('Đã xóa kỳ chèn tua lễ.');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Không thể xóa kỳ trực lễ.');
      } finally {
        setIsSaving(false);
      }
    },
    [canEdit, onSaveHolidayPeriods, sortedPeriods, selectedPeriodId, editingId],
  );

  const handleAddGridDoctor = useCallback(
    (dateStr: string, doctorName: string) => {
      if (!canEdit) return;
      const currentDoctors =
        holidaySchedule.doctorOverrides[dateStr] ||
        getDoctorsForDate(parseLocalDateString(dateStr)) ||
        [];
      if (currentDoctors.length >= 6) return;
      if (currentDoctors.includes(doctorName)) return;
      onUpdateHolidayDoctors(dateStr, [...currentDoctors, doctorName]);
    },
    [canEdit, holidaySchedule.doctorOverrides, getDoctorsForDate, onUpdateHolidayDoctors],
  );

  const handleRemoveGridDoctor = useCallback(
    (dateStr: string, doctorIndex: number) => {
      if (!canEdit) return;
      const currentDoctors =
        holidaySchedule.doctorOverrides[dateStr] ||
        getDoctorsForDate(parseLocalDateString(dateStr)) ||
        [];
      const newDoctors = currentDoctors.filter((_, i) => i !== doctorIndex);
      onUpdateHolidayDoctors(dateStr, newDoctors);
    },
    [canEdit, holidaySchedule.doctorOverrides, getDoctorsForDate, onUpdateHolidayDoctors],
  );

  const handleExportPDF = useCallback(async () => {
    if (!effectiveGridSchedule.startDate || !effectiveGridSchedule.endDate) return;
    try {
      await exportHolidayToPDF(
        calendarGrid,
        effectiveGridSchedule.startDate,
        effectiveGridSchedule.endDate,
      );
    } catch (error) {
      console.error('Export failed:', error);
    }
  }, [calendarGrid, effectiveGridSchedule]);

  const formatDateDisplay = (dateStr: string | null) => {
    if (!dateStr) return '';
    const d = parseLocalDateString(dateStr);
    return d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const getDayName = (date: Date) => {
    const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    return days[date.getDay()];
  };

  const phaseLabel = (phase: 'before' | 'during' | 'after') => {
    if (phase === 'before') return 'Trước lễ';
    if (phase === 'during') return 'Trong lễ';
    return 'Sau lễ (nối tiếp)';
  };

  return (
    <div className="holiday-roster">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <span>Lịch Trực Lễ Tết</span>
          </h2>
          {effectiveGridSchedule.startDate && effectiveGridSchedule.endDate ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {selectedPeriod ? `${selectedPeriod.name}: ` : ''}
              {formatDateDisplay(effectiveGridSchedule.startDate)} →{' '}
              {formatDateDisplay(effectiveGridSchedule.endDate)}
              <span className="ml-2 text-indigo-600 dark:text-indigo-400 font-medium">
                ({calendarGrid.length} ngày)
              </span>
            </p>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Mỗi kỳ Lễ / Tết có thêm một tua trực riêng. Hết kỳ, bốn tua xoay tiếp như thường.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {canEdit && onSaveHolidayPeriods && (
            <button
              type="button"
              onClick={openNewPeriodForm}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              + Thêm kỳ Lễ / Tết mới
            </button>
          )}
          {calendarGrid.length > 0 && (
            <button onClick={handleExportPDF} className="holiday-export-button">
              <DownloadIcon className="h-4 w-4" />
              <span>Xuất PDF</span>
            </button>
          )}
        </div>
      </div>

      {!canEdit && (
        <p className="mb-4 rounded-xl border border-slate-200 bg-white/80 px-4 py-2.5 text-sm font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
          Bạn đang ở chế độ chỉ xem. Muốn thêm hoặc sửa kỳ Lễ / Tết, hãy mở khóa chỉnh sửa.
        </p>
      )}

      {formError && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {formError}
        </div>
      )}

      {formSuccess && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {formSuccess}
        </div>
      )}

      {/* Saved Periods List */}
      {sortedPeriods.length > 0 && (
        <div className="mb-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">
            Các kỳ chèn Tua Lễ / Tết đã lưu ({sortedPeriods.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {sortedPeriods.map((period) => {
              const isSelected = period.id === activeSelectedPeriodId;
              const isFrozen = period.startDate < minEditableDate;
              return (
                <div
                  key={period.id}
                  onClick={() => setSelectedPeriodId(period.id)}
                  className={`rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        {period.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatDateShort(period.startDate)} → {formatDateShort(period.endDate)}
                      </div>
                    </div>
                    {isFrozen && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        Đã khóa
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-medium text-indigo-700 dark:text-indigo-300">
                      {period.tourName}
                    </span>{' '}
                    ({period.doctors.length} BS): {period.doctors.join(', ')}
                  </div>
                  {canEdit && onSaveHolidayPeriods && !isFrozen && (
                    <div
                      className="mt-3 flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openEditPeriodForm(period)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleDeletePeriod(period)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Period Editor Form */}
      {isEditorOpen && canEdit && onSaveHolidayPeriods && (
        <div className="holiday-period-panel rounded-xl p-5 mb-6 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
              {editingId ? 'Chỉnh sửa kỳ chèn Tua Lễ / Tết' : 'Thiết lập kỳ chèn Tua 5 mới'}
            </h3>
            {sortedPeriods.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIsEditorOpen(false);
                  setEditingId(null);
                  setFormError(null);
                }}
                className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Đóng
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div>
              <label
                htmlFor="holiday-period-name"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Tên kỳ Lễ / Tết
              </label>
              <input
                id="holiday-period-name"
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Ví dụ: Tết Nguyên Đán 2027"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="holiday-period-tour-name"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Tên tua mới (Tua 5)
              </label>
              <input
                id="holiday-period-tour-name"
                type="text"
                value={draftTourName}
                onChange={(e) => setDraftTourName(e.target.value)}
                placeholder="Tua Tết"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="holiday-period-start"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Từ ngày
              </label>
              <input
                id="holiday-period-start"
                type="date"
                min={minEditableDate}
                value={draftStartDate}
                onChange={(e) => setDraftStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="holiday-period-end"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Đến ngày
              </label>
              <input
                id="holiday-period-end"
                type="date"
                min={draftStartDate || minEditableDate}
                value={draftEndDate}
                onChange={(e) => setDraftEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
            <div>
              <label
                htmlFor="holiday-period-insertion"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Vị trí chèn trong vòng xoay 4 tua
              </label>
              <select
                id="holiday-period-insertion"
                value={draftInsertionIndex}
                onChange={(e) => setDraftInsertionIndex(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
              >
                <option value={0}>
                  Đầu chu kỳ (trước{' '}
                  {activeRosterAtStart.tourOrder[0]
                    ? tourLabel(activeRosterAtStart, activeRosterAtStart.tourOrder[0])
                    : 'Tua 1'}
                  )
                </option>
                {activeRosterAtStart.tourOrder.map((tourId, index) => (
                  <option key={tourId} value={index + 1}>
                    Sau {tourLabel(activeRosterAtStart, tourId)} (vị trí {index + 2})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Bác sĩ của {draftTourName.trim() || 'Tua Tết'} ({draftDoctors.length}/6)
              </span>
              <div className="flex flex-wrap gap-2 mb-2">
                {draftDoctors.map((doc, idx) => (
                  <span
                    key={`${doc}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-200 text-xs font-medium"
                  >
                    <span>
                      {idx + 1}. {doc}
                    </span>
                    <button
                      type="button"
                      aria-label={`Xóa ${doc}`}
                      onClick={() => handleRemoveDraftDoctor(idx)}
                      className="text-indigo-600 hover:text-rose-600 dark:text-indigo-300"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {draftDoctors.length === 0 && (
                  <span className="text-xs text-slate-400">Chưa có bác sĩ nào trong tua lễ.</span>
                )}
              </div>

              {draftDoctors.length < 6 && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    aria-label="Chọn bác sĩ có sẵn"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleAddDraftDoctor(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
                  >
                    <option value="">+ Chọn từ danh sách hiện có...</option>
                    {allDoctors
                      .filter(
                        (d) =>
                          !draftDoctors.some(
                            (chosen) =>
                              chosen.trim().toLocaleLowerCase('vi-VN') ===
                              d.name.trim().toLocaleLowerCase('vi-VN'),
                          ),
                      )
                      .map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                  </select>

                  <div className="flex gap-1.5 flex-1">
                    <input
                      type="text"
                      aria-label="Nhập tên bác sĩ mới"
                      value={newDoctorInput}
                      onChange={(e) => setNewDoctorInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDraftDoctor(newDoctorInput);
                          setNewDoctorInput('');
                        }
                      }}
                      placeholder="Hoặc gõ tên BS mới..."
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleAddDraftDoctor(newDoctorInput);
                        setNewDoctorInput('');
                      }}
                      className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                    >
                      Thêm mới
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Preview */}
          {previewResult.error && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {previewResult.error}
            </div>
          )}

          {previewResult.preview && (
            <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-50/70 dark:bg-slate-900/40">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">
                Xem trước xoay tua: Trước – Trong – Sau kỳ lễ
              </h4>

              {previewResult.preview.warnings.length > 0 && (
                <div className="mb-3 space-y-1.5">
                  {previewResult.preview.warnings.map((w, idx) => (
                    <div
                      key={`${w.date}-${w.kind}-${idx}`}
                      className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                        w.kind === 'consecutive'
                          ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                          : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                      }`}
                    >
                      {w.kind === 'consecutive'
                        ? 'Cảnh báo trực 2 ngày liên tiếp'
                        : 'Lưu ý nghỉ cách 1 ngày'}
                      : {w.doctors.join(', ')} (ngày {formatDateShort(w.previousDate)} và{' '}
                      {formatDateShort(w.date)})
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                      <th className="py-1.5 pr-3">Ngày</th>
                      <th className="py-1.5 pr-3">Giai đoạn</th>
                      <th className="py-1.5 pr-3">Tua trực</th>
                      <th className="py-1.5">Danh sách bác sĩ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewResult.preview.rows.map((row) => (
                      <tr
                        key={row.date}
                        className={`border-b border-slate-100 dark:border-slate-800 ${
                          row.isHolidayTour
                            ? 'bg-indigo-50/80 dark:bg-indigo-950/40 font-medium'
                            : ''
                        }`}
                      >
                        <td className="py-1.5 pr-3 whitespace-nowrap text-slate-700 dark:text-slate-200">
                          {formatDateShort(row.date)} ({getDayName(parseLocalDateString(row.date))})
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {phaseLabel(row.phase)}
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          <span
                            className={
                              row.isHolidayTour
                                ? 'text-indigo-700 dark:text-indigo-300 font-semibold'
                                : 'text-slate-700 dark:text-slate-200'
                            }
                          >
                            {row.after.tourName || '—'}
                          </span>
                        </td>
                        <td className="py-1.5 text-slate-600 dark:text-slate-300">
                          {row.after.doctors.join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            {sortedPeriods.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIsEditorOpen(false);
                  setEditingId(null);
                  setFormError(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                Hủy
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSavePeriod}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu kỳ chèn tua'}
            </button>
          </div>
        </div>
      )}

      {/* Calendar Grid */}
      {calendarGrid.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {calendarGrid.map((day) => {
            const dateStr = getDateString(day.date);
            const isSelected = selectedDay === dateStr;
            const dayName = getDayName(day.date);

            return (
              <div
                key={dateStr}
                onClick={() => {
                  if (canEdit) setSelectedDay(isSelected ? null : dateStr);
                }}
                className={`relative p-4 rounded-2xl border-2 transition-all ${canEdit ? 'cursor-pointer' : 'cursor-default'} ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 shadow-lg shadow-indigo-500/20'
                    : day.isModified
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20'
                      : day.isWeekend
                        ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-indigo-300'
                }`}
              >
                {/* Day header */}
                <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-lg font-bold ${
                        day.isToday
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : day.isWeekend
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {day.date.getDate()}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        day.isWeekend
                          ? 'bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400'
                      }`}
                    >
                      {dayName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {day.isModified && canEdit && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onResetHolidayDay(dateStr);
                        }}
                        className="p-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors"
                        title="Reset về lịch gốc"
                      >
                        <RefreshIcon className="h-4 w-4 text-amber-600" />
                      </button>
                    )}
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {day.doctors.length}/6
                    </span>
                  </div>
                </div>

                {/* Doctor list */}
                <div className="space-y-1.5">
                  {day.doctors.map((doc, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        {i + 1}
                      </span>
                      <span className="truncate flex-1">{doc}</span>
                      {isSelected && canEdit && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveGridDoctor(dateStr, i);
                          }}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-900/50 rounded transition-colors"
                        >
                          <XIcon className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}

                  {/* Add doctor dropdown - only when selected */}
                  {day.doctors.length < 6 && isSelected && canEdit && (
                    <select
                      className="w-full mt-2 px-3 py-2 text-sm rounded-lg border border-indigo-300 dark:border-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-950 dark:text-indigo-100 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      onChange={(e) => {
                        if (e.target.value) {
                          handleAddGridDoctor(dateStr, e.target.value);
                          e.target.value = '';
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      defaultValue=""
                    >
                      <option value="">+ Thêm bác sĩ...</option>
                      {allDoctors
                        .filter((d) => {
                          const normalizedName = d.name.trim().toLowerCase();
                          return !day.doctors.some(
                            (assignedName) => assignedName.trim().toLowerCase() === normalizedName,
                          );
                        })
                        .map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-800/50 dark:to-slate-900/50 rounded-2xl p-12 text-center border-2 border-dashed border-slate-200 dark:border-slate-700">
          <CalendarIcon className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-300 mb-1">
            {sortedPeriods.length > 0 ? 'Chưa chọn kỳ Lễ / Tết' : 'Chưa có kỳ Lễ / Tết nào'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {sortedPeriods.length > 0
              ? 'Bấm vào một kỳ đã lưu để xem chi tiết từng ngày'
              : canEdit
                ? 'Bấm “Thêm kỳ Lễ / Tết mới” để bắt đầu'
                : 'Lịch sẽ hiện ở đây sau khi người quản lý thêm kỳ Lễ / Tết'}
          </p>
        </div>
      )}

      {/* Instructions */}
      {calendarGrid.length > 0 && (
        <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700">
          <p className="text-sm text-slate-600 dark:text-slate-400 text-center">
            💡 <strong>Hướng dẫn:</strong>{' '}
            {canEdit ? 'Click vào ô ngày để thêm/xóa bác sĩ trực' : 'Mở khóa để chỉnh bác sĩ trực'}{' '}
            • Tối đa 6 bác sĩ/ngày •
            <span className="inline-flex items-center gap-1 ml-1">
              <span className="w-3 h-3 rounded-full bg-amber-400"></span> Đã chỉnh sửa
            </span>
          </p>
        </div>
      )}
    </div>
  );
};

export default HolidayScheduleView;
