import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import RotationSettings from '../components/settings/RotationSettings';
import base from '../data/schedule_base.json';
import { RotationConfig } from '../types';
vi.mock('../services/scheduleStorage', () => ({
  loadBaseScheduleData: vi.fn(),
  loadMonthScheduleData: vi.fn(),
}));
import { loadBaseScheduleData, loadMonthScheduleData } from '../services/scheduleStorage';
const config = base.rotationConfig as RotationConfig;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-10-20T09:00:00+07:00'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const PREVIEWED = 'Đã xem trước từ dữ liệu online. Chưa ghi thay đổi.';
function removeLastOfFirstTour() {
  const first = config.baseline.tours.find((t) => t.id === config.baseline.tourOrder[0])!;
  fireEvent.click(screen.getAllByRole('button', { name: /khỏi tua/ })[first.doctorIds.length - 1]);
}
const openSwap = () => fireEvent.click(screen.getByRole('button', { name: /^Xoay tua 3 tháng/ }));
function chooseDate(date: string) {
  fireEvent.click(screen.getByRole('button', { name: /^Ngày áp dụng/ }));
  // Lịch mở ở tháng đang chọn; bấm lùi/tới cho đến đúng tháng cần.
  const wanted = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  for (let i = 0; i < 12; i++) {
    const [, m, y] = screen.getByText(/^Tháng \d+, \d{4}$/).textContent!.match(/(\d+), (\d+)/)!;
    const shown = Number(y) * 12 + Number(m);
    if (shown === wanted) break;
    fireEvent.click(
      screen.getByRole('button', { name: shown < wanted ? 'Tháng sau' : 'Tháng trước' }),
    );
  }
  const label = new Date(`${date}T00:00:00`).toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  });
  fireEvent.click(screen.getByRole('button', { name: label }));
}
async function preview(
  canWrite = true,
  date = '2026-11-07',
  onApply = vi.fn().mockResolvedValue(undefined),
) {
  vi.mocked(loadBaseScheduleData).mockResolvedValue({ data: base, updatedAt: 'base-stamp' });
  vi.mocked(loadMonthScheduleData).mockResolvedValue({ data: null, updatedAt: null });
  render(<RotationSettings config={config} canWrite={canWrite} onApply={onApply} />);
  openSwap();
  chooseDate(date);
  await screen.findByText(PREVIEWED);
  return onApply;
}
describe('rotation settings safety', () => {
  it('allows restoring members on the latest effective date without changing rotation order', async () => {
    const changed = structuredClone(config);
    const roster = structuredClone(changed.baseline);
    const tour = roster.tours.find((t) => t.id === roster.tourOrder[0])!;
    const removed = tour.doctorIds.pop()!;
    changed.versions.push({
      id: 'removed-member',
      effectiveDate: '2026-11-01',
      kind: 'members',
      roster,
      cycleMonth: '2026-11',
      createdAt: '2026-10-20T00:00:00Z',
      createdBy: 'editor',
    });
    vi.mocked(loadBaseScheduleData).mockResolvedValue({
      data: { ...base, rotationConfig: changed },
      updatedAt: 'base-stamp',
    });
    vi.mocked(loadMonthScheduleData).mockResolvedValue({ data: null, updatedAt: null });
    const save = vi.fn().mockResolvedValue(undefined);
    render(<RotationSettings config={changed} canWrite onApply={save} />);
    chooseDate('2026-11-01');
    fireEvent.change(screen.getAllByRole('combobox', { name: /Thêm bác sĩ vào tua/ })[0], {
      target: { value: removed },
    });
    await screen.findByText(PREVIEWED);
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng từ 1/11/2026' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].roster).toEqual(changed.baseline);
    expect(save.mock.calls[0][0].effectiveDate).toBe('2026-11-01');
    expect(save.mock.calls[0][0].cycleMonth).toBe('2026-11');
    expect(changed.versions).toHaveLength(1);
  });
  it('preserves edited members when selecting or changing the effective date and saves them', async () => {
    vi.mocked(loadBaseScheduleData).mockResolvedValue({ data: base, updatedAt: 'base-stamp' });
    vi.mocked(loadMonthScheduleData).mockResolvedValue({ data: null, updatedAt: null });
    const save = vi.fn().mockResolvedValue(undefined);
    const original = structuredClone(config);
    render(<RotationSettings config={config} canWrite onApply={save} />);
    const firstTour = config.baseline.tours.find((t) => t.id === config.baseline.tourOrder[0])!;
    removeLastOfFirstTour();
    chooseDate('2026-11-06');
    await screen.findByText(PREVIEWED);
    chooseDate('2026-11-08');
    expect(screen.queryByRole('button', { name: /Áp dụng từ/ })).not.toBeInTheDocument();
    await screen.findByText(PREVIEWED);
    expect(save).not.toHaveBeenCalled();
    const exception = screen.queryByLabelText('Cho phép áp dụng dù có trực hai ngày liên tiếp');
    if (exception) {
      fireEvent.click(exception);
      fireEvent.change(screen.getByLabelText('Lý do ngoại lệ'), {
        target: { value: 'Đã thống nhất' },
      });
      fireEvent.click(screen.getByLabelText(/Tôi đã xem các ngày/));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng từ 8/11/2026' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const version = save.mock.calls[0][0];
    expect(version.kind).toBe('members');
    expect(version.effectiveDate).toBe('2026-11-08');
    expect(
      version.roster.tours.find((t: { id: string }) => t.id === firstTour.id).doctorIds,
    ).toEqual(firstTour.doctorIds.slice(0, -1));
    expect(config).toEqual(original);
    await screen.findByText('Đã lưu online và đọc lại phiên bản thành công.');
  });
  it('treats the baseline month as already rotated and never writes on selection', () => {
    const save = vi.fn();
    render(<RotationSettings config={config} canWrite onApply={save} />);
    expect(screen.getByRole('button', { name: /^Xoay tua 3 tháng/ })).toHaveTextContent(
      'Kỳ tới 2/2027',
    );
    openSwap();
    expect(screen.getByLabelText('Kỳ xoay tới')).toHaveTextContent(
      'Bs. Tiến đổi lượt với Bs. Thuận',
    );
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument(); // không còn ô chọn tua mốc
    expect(save).not.toHaveBeenCalled();
  });
  it('keeps the planned quarter and does not offer a second swap after saving', async () => {
    const save = await preview(true, '2026-12-02');
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng từ 2/12/2026' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].cycleMonth).toBe('2027-02');
    await screen.findByText('Đã lưu online và đọc lại phiên bản thành công.');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: /Áp dụng từ/ })).not.toBeInTheDocument();
  });
  it('does not preview a swap again while one is already scheduled', () => {
    const changed = structuredClone(config);
    changed.versions.push({
      id: 'scheduled-swap',
      effectiveDate: '2027-02-01',
      kind: 'swap',
      roster: changed.baseline,
      pivotTourId: 'tour-3',
      partnerTourId: 'tour-1',
      cycleMonth: '2027-02',
      createdAt: '2026-10-20T00:00:00Z',
      createdBy: 'editor',
    });
    render(<RotationSettings config={changed} canWrite onApply={vi.fn()} />);
    openSwap();
    expect(screen.getByRole('button', { name: /Lên lịch luôn kỳ sau/ })).toHaveTextContent(
      'tháng 5/2027',
    );
    expect(screen.queryByRole('button', { name: /^Ngày áp dụng/ })).not.toBeInTheDocument();
  });
  it('keeps doctors in a tour from being deleted and keeps edits across sections', () => {
    render(<RotationSettings config={config} canWrite onApply={vi.fn()} />);
    removeLastOfFirstTour();
    fireEvent.click(screen.getByRole('button', { name: 'Danh sách bác sĩ' }));
    expect(screen.getByRole('button', { name: 'Xóa Bs. Tòng' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Tên bác sĩ mới'), { target: { value: 'Bs. Thử' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm bác sĩ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thành viên tua' }));
    fireEvent.change(screen.getAllByRole('combobox', { name: /Thêm bác sĩ vào tua/ })[0], {
      target: {
        value: screen.getAllByRole<HTMLOptionElement>('option', { name: 'Bs. Thử' })[0].value,
      },
    });
    expect(screen.getByText('Mới')).toBeInTheDocument();
  });
  it('describes a doctor rename as a rename, not as a member swap', async () => {
    vi.mocked(loadBaseScheduleData).mockResolvedValue({ data: base, updatedAt: 'base-stamp' });
    vi.mocked(loadMonthScheduleData).mockResolvedValue({ data: null, updatedAt: null });
    render(<RotationSettings config={config} canWrite onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Danh sách bác sĩ' }));
    fireEvent.change(screen.getByDisplayValue('Bs. Tân'), { target: { value: 'Bs. Tâm' } });
    await screen.findByText(PREVIEWED);
    expect(screen.getByText('Sửa tên: Bs. Tân → Bs. Tâm')).toBeInTheDocument();
    expect(screen.queryByText(/thêm Bs\. Tâm|bớt Bs\. Tân/)).not.toBeInTheDocument();
  });
  it('reports unsaved member edits so leaving settings can be confirmed', () => {
    const dirty = vi.fn();
    render(<RotationSettings config={config} canWrite onApply={vi.fn()} onDirtyChange={dirty} />);
    expect(dirty).toHaveBeenLastCalledWith(false);
    removeLastOfFirstTour();
    expect(dirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ thay đổi' }));
    expect(dirty).toHaveBeenLastCalledWith(false);
  });
  it('blocks consecutive duties until reason and separate confirmation are provided', async () => {
    const save = await preview();
    const apply = screen.getByRole('button', { name: 'Áp dụng từ 7/11/2026' });
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Cho phép áp dụng dù có trực hai ngày liên tiếp'));
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do ngoại lệ'), {
      target: { value: 'Bất khả kháng, đã thống nhất' },
    });
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Tôi đã xem các ngày/));
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].exceptionReason).toContain('Bất khả kháng');
  });
  it('allows read-only preview but never applies', async () => {
    const save = await preview(false, '2026-11-06');
    expect(screen.getByRole('button', { name: 'Áp dụng từ 6/11/2026' })).toBeDisabled();
    expect(save).not.toHaveBeenCalled();
  });
  it('invalidates preview when the effective date changes', async () => {
    await preview(true, '2026-11-06');
    chooseDate('2026-11-08');
    expect(screen.queryByRole('button', { name: /Áp dụng từ/ })).not.toBeInTheDocument();
  });
  it('requires repreview after a server conflict and never reports success', async () => {
    const save = vi.fn().mockRejectedValue(new Error('schedule_conflict'));
    await preview(true, '2026-11-06', save);
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng từ 6/11/2026' }));
    await screen.findByText(/schedule_conflict/);
    expect(screen.queryByRole('button', { name: /Áp dụng từ/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Đã lưu online và đọc lại/)).not.toBeInTheDocument();
  });
  it('locks November effective dates and starts at December 1 when today is in November 2026', () => {
    vi.setSystemTime(new Date('2026-11-05T23:15:00+07:00'));
    render(<RotationSettings config={config} canWrite onApply={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Ngày áp dụng/ })).toHaveTextContent('1/12/2026');
  });
});
