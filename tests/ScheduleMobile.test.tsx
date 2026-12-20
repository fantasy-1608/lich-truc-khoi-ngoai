import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScheduleView from '../components/schedule/ScheduleView';

const props = {
  tours: [],
  tourOrder: [],
  tourOverrides: {},
  doctorOverrides: {},
  scheduleSnapshots: {},
  showAddDoctorShortcut: false,
  allDoctors: [],
  doctorsById: {},
  toursById: {},
  getDoctorsForDate: (date: Date) => (date.getDate() === 19 ? ['Bs. Một', 'Bs. Hai'] : ['Bs. Ba']),
  rotationStartDate: null,
  onSwapTours: vi.fn(),
  onSwapDoctors: vi.fn(),
  onReplaceDoctor: vi.fn(),
  onAddDoctorToDate: vi.fn(),
  onResetOverrides: vi.fn(),
  canManageShiftRequests: false,
  canEdit: false,
  isMobilePortrait: true,
  showMobileEditNotice: false,
  shiftRequests: [],
  shiftRequestsLoading: false,
  pendingRequestCountsByDate: {},
  onSubmitShiftRequest: vi.fn(),
  onUpdateShiftRequestReview: vi.fn(),
  departmentAssignments: {},
};

describe('lịch trên điện thoại', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 19, 9));
    localStorage.clear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 375 } as DOMRect);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('chỉ còn một ô chọn bác sĩ; chọn tên là đánh dấu ngay ngày và dòng trực', () => {
    const { container } = render(<ScheduleView {...props} />);
    expect(screen.queryByPlaceholderText('Tìm bác sĩ…')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Đánh dấu ca của tôi')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Chọn bác sĩ' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('option', { name: 'Bs. Hai' }));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('Bs. Hai');

    const day = screen.getByRole('button', { name: /19\/12\/2026, hôm nay, Bs\. Hai trực/ });
    expect(within(day).getByText('Trực')).toBeInTheDocument();
    const marked = container.querySelectorAll('.is-marked-doctor');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent('Bs. Hai');

    // Khung chọn trượt theo ngày được bấm (T7 là ô thứ 6, T2 là ô đầu).
    const thumb = container.querySelector<HTMLElement>('.strip-thumb')!;
    expect(thumb.style.getPropertyValue('--i')).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: /14\/12\/2026/ }));
    expect(thumb.style.getPropertyValue('--i')).toBe('0');
    expect(thumb.dataset.dir).toBe('-1');
  });

  it('bấm × bỏ chọn bác sĩ, gỡ đánh dấu và quên tên đã lưu', () => {
    const { container } = render(<ScheduleView {...props} />);
    const clearName = { name: 'Bỏ chọn bác sĩ' };
    expect(screen.queryByRole('button', clearName)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn bác sĩ' }));
    fireEvent.click(screen.getByRole('option', { name: 'Bs. Hai' }));
    fireEvent.click(screen.getByRole('button', clearName));

    expect(screen.getByRole('button', { name: 'Chọn bác sĩ' })).toHaveTextContent('Chọn bác sĩ…');
    expect(screen.queryByRole('button', clearName)).not.toBeInTheDocument();
    expect(container.querySelectorAll('.is-marked-doctor')).toHaveLength(0);
    expect(localStorage.getItem('roster_my_doctor_name')).toBeFalsy();
  });
});
