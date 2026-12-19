import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DepartmentDayCell from '../components/department/DepartmentDayCell';
import ShiftRequestsPanel from '../components/schedule/ShiftRequestsPanel';

describe('gọn giao diện xem', () => {
  it('thu kíp trực thành một dòng tên tua nhưng vẫn giữ đủ tên bên trong', () => {
    render(
      <DepartmentDayCell
        day={{
          date: new Date(2026, 11, 19),
          isCurrentMonth: true,
          isToday: false,
          isWeekend: true,
        }}
        assignments={undefined}
        onCallDoctors={['Bs. Một', 'Bs. Hai']}
        tourName="Bs. Trưởng"
        showPkdv={false}
        onOpenEditor={vi.fn()}
      />,
    );
    expect(screen.getByText('Tua Bs. Trưởng')).toBeInTheDocument();
    expect(screen.getByText('Bs. Hai')).toBeInTheDocument();
    expect(screen.queryByText('T7/CN')).not.toBeInTheDocument();
  });

  it('không hiện khung yêu cầu cho người chỉ xem', () => {
    const { container } = render(
      <ShiftRequestsPanel
        canManage={false}
        isLoading={false}
        requests={[]}
        onGoToDate={vi.fn()}
        onUpdateReview={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
