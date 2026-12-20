import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DepartmentDayCell from '../components/department/DepartmentDayCell';

afterEach(cleanup);

const renderCell = (canEdit: boolean) => {
  const onOpenEditor = vi.fn();
  const onToggleDoctor = vi.fn();
  render(
    <DepartmentDayCell
      day={{ date: new Date(2026, 11, 1), isCurrentMonth: true, isWeekend: false, isToday: false }}
      assignments={{ ungTruc: ['Bs. A'] }}
      onCallDoctors={undefined}
      showPkdv={false}
      onOpenEditor={onOpenEditor}
      onToggleDoctor={onToggleDoctor}
      canEdit={canEdit}
    />,
  );
  fireEvent.click(screen.getByText('Bs. A'));
  return { onOpenEditor, onToggleDoctor };
};

describe('chọn tên bác sĩ trong Hoạt động khoa', () => {
  it('người chỉ xem bấm tên là chọn để theo dõi, không mở bảng sửa', () => {
    const { onOpenEditor, onToggleDoctor } = renderCell(false);
    expect(onToggleDoctor).toHaveBeenCalledWith('Bs. A');
    expect(onOpenEditor).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Thêm bác sĩ/ })).toBeNull();
  });

  it('người có quyền sửa bấm tên vẫn mở bảng sửa', () => {
    const { onOpenEditor, onToggleDoctor } = renderCell(true);
    expect(onOpenEditor).toHaveBeenCalled();
    expect(onToggleDoctor).not.toHaveBeenCalled();
  });
});
