import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BalancePanel from '../components/department/BalancePanel';

afterEach(cleanup);

// Tháng rất xa trong tương lai để không bao giờ bị khóa.
const props = {
  currentDate: new Date(2099, 0, 1),
  doctors: ['Bs. A', 'Bs. B'],
  departmentAssignments: { '2099-01-05': { ungTruc: ['Bs. A'], pkdk: ['Bs. B'] } },
  getDoctorsForDate: () => [],
};

describe('BalancePanel', () => {
  it('người có quyền sửa xếp được theo gợi ý và hoàn tác', () => {
    const onApply = vi.fn();
    render(<BalancePanel {...props} onApply={onApply} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Xếp' })[0]);
    expect(onApply).toHaveBeenLastCalledWith(expect.any(Date), expect.any(String), [
      expect.any(String),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(onApply).toHaveBeenLastCalledWith(expect.any(Date), expect.any(String), []);
  });

  it('người chỉ xem thấy gợi ý nhưng không có nút sửa', () => {
    render(<BalancePanel {...props} />);

    expect(screen.getByRole('heading', { name: /chỗ trống/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xếp' })).toBeNull();
  });
});
