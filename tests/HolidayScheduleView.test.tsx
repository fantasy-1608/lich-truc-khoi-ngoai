import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HolidayScheduleView from '../components/holiday/HolidayScheduleView';
import base from '../data/schedule_base.json';
import { HolidayScheduleData, RotationConfig } from '../types';
import { resolveDay } from '../utils/rotation';

const rotationConfig = base.rotationConfig as RotationConfig;
const emptyHolidaySchedule: HolidayScheduleData = {
  startDate: null,
  endDate: null,
  doctorOverrides: {},
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-11-25T09:00:00+07:00'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('HolidayScheduleView (5th tour insertion)', () => {
  it('allows creating a new Tet period with a brand-new doctor, previews Before/During/After, and saves', async () => {
    const onSaveHolidayPeriods = vi.fn().mockResolvedValue(undefined);

    render(
      <HolidayScheduleView
        holidaySchedule={emptyHolidaySchedule}
        allDoctors={rotationConfig.baseline.doctors}
        tours={rotationConfig.baseline.tours}
        getDoctorsForDate={(date) => {
          const y = date.getFullYear();
          const m = String(date.getMonth() + 1).padStart(2, '0');
          const d = String(date.getDate()).padStart(2, '0');
          return resolveDay(`${y}-${m}-${d}`, rotationConfig, {}).doctors;
        }}
        onSetHolidayPeriod={vi.fn()}
        onSetHolidayTour={vi.fn()}
        onSetHolidayInsertionIndex={vi.fn()}
        onUpdateHolidayDoctors={vi.fn()}
        onResetHolidayDay={vi.fn()}
        rotationConfig={rotationConfig}
        holidayPeriods={[]}
        onSaveHolidayPeriods={onSaveHolidayPeriods}
        canEdit
      />,
    );

    fireEvent.change(screen.getByLabelText('Tên kỳ Lễ / Tết'), {
      target: { value: 'Tết Đinh Mùi 2027' },
    });
    fireEvent.change(screen.getByLabelText('Tên tua mới (Tua 5)'), {
      target: { value: 'Tua Tết CTCH' },
    });
    fireEvent.change(screen.getByLabelText('Từ ngày'), {
      target: { value: '2027-02-05' },
    });
    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2027-02-10' },
    });
    fireEvent.change(screen.getByLabelText('Vị trí chèn trong vòng xoay 4 tua'), {
      target: { value: '1' },
    });

    fireEvent.change(screen.getByLabelText('Nhập tên bác sĩ mới'), {
      target: { value: 'Bs. Tăng Cường Tết' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm mới' }));

    expect(screen.getByText('Xem trước xoay tua: Trước – Trong – Sau kỳ lễ')).toBeInTheDocument();
    expect(screen.getAllByText('Tua Tết CTCH').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bs. Tăng Cường Tết').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu kỳ chèn tua' }));

    await waitFor(() => expect(onSaveHolidayPeriods).toHaveBeenCalledTimes(1));
    const saved = onSaveHolidayPeriods.mock.calls[0][0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Tết Đinh Mùi 2027',
      tourName: 'Tua Tết CTCH',
      startDate: '2027-02-05',
      endDate: '2027-02-10',
      insertionIndex: 1,
      doctors: ['Bs. Tăng Cường Tết'],
    });
  });
});
