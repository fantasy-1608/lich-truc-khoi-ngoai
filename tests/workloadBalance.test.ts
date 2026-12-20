import { describe, expect, it } from 'vitest';
import { buildWorkloadReport } from '../utils/workloadBalance';

// Tháng 1/2027: ngày 4 là thứ Hai. "Bây giờ" là tháng 12/2026 nên tháng 1 còn sửa được.
const now = new Date(2026, 11, 20);
const month = new Date(2027, 0, 1);
const key = (day: number) => `2027-01-${String(day).padStart(2, '0')}`;
const weekdays = Array.from({ length: 31 }, (_, i) => i + 1).filter((day) => {
  const weekday = new Date(2027, 0, day).getDay();
  return weekday !== 0 && weekday !== 6;
});

const filled = (ungTruc: (day: number) => string, pkdk: (day: number) => string) =>
  Object.fromEntries(
    weekdays.map((day) => [key(day), { ungTruc: [ungTruc(day)], pkdk: [pkdk(day)] }]),
  );

describe('buildWorkloadReport', () => {
  it('gợi ý chuyển việc từ người nhiều sang người ít mà không trùng trực', () => {
    const assignments = filled(
      () => 'Bs. A',
      (day) => (day === 4 ? 'Bs. B' : 'Bs. A'),
    );
    const onCall = (date: Date) => (date.getDate() === 5 ? ['Bs. B'] : []);
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. B'],
      assignments,
      getDoctorsForDate: onCall,
      now,
    });

    expect(report.level).toBe('high');
    expect(report.moves.length).toBeGreaterThan(0);
    report.moves.forEach((move) => {
      expect(move.from).toBe('Bs. A');
      expect(move.to).toBe('Bs. B');
      // 4: Bs. B đã có việc; 5: đang trực; 6: trực hôm trước
      expect([4, 5, 6]).not.toContain(move.date.getDate());
    });
  });

  it('không xếp PK cho người chưa từng làm PK', () => {
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. B'],
      assignments: filled(
        (day) => (day === 4 ? 'Bs. B' : 'Bs. A'),
        () => 'Bs. A',
      ),
      getDoctorsForDate: () => [],
      now,
    });

    expect(report.moves.length).toBeGreaterThan(0);
    expect(report.moves.every((move) => move.role === 'ungTruc')).toBe(true);
  });

  it('tìm người đang trực hoặc ra trực và chọn người rảnh để thay', () => {
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. B', 'Bs. C'],
      assignments: {
        [key(5)]: { ungTruc: ['Bs. A'], pkdk: ['Bs. B'] },
        [key(12)]: { ungTruc: ['Bs. C'], pkdk: ['Bs. C'] },
      },
      // Ngày 5: Bs. A đang trực. Ngày 4: Bs. B trực, nên ngày 5 ra trực.
      getDoctorsForDate: (date) =>
        date.getDate() === 5 ? ['Bs. A'] : date.getDate() === 4 ? ['Bs. B'] : [],
      now,
    });

    const onDay5 = report.clashes.filter((clash) => clash.date.getDate() === 5);
    expect(onDay5.map((clash) => [clash.from, clash.reason])).toEqual([
      ['Bs. A', 'đang trực'],
      ['Bs. B', 'ra trực'],
    ]);
    // Chỉ còn Bs. C rảnh: thay được một ca, không xếp hai việc trong ngày.
    expect(onDay5.map((clash) => clash.to)).toEqual(['Bs. C', null]);
    expect(report.moves).toEqual([]);
  });

  it('PKDV trống chỉ được báo ở thứ thường có xếp', () => {
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. B', 'Bs. C'],
      // Ngày 4 và 11 là thứ Hai có PKDV.
      assignments: { [key(4)]: { pkdv: ['Bs. A'] }, [key(11)]: { pkdv: ['Bs. A'] } },
      getDoctorsForDate: () => [],
      now,
    });

    const days = report.gaps.filter((gap) => gap.role === 'pkdv').map((gap) => gap.date.getDate());
    expect(days).toEqual([18, 25]);
  });

  it('báo chỗ trống trước và chưa gợi ý chuyển việc', () => {
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. B'],
      assignments: { [key(4)]: { ungTruc: ['Bs. A'], pkdk: ['Bs. B'] } },
      getDoctorsForDate: () => [],
      now,
    });

    expect(report.gaps.length).toBe((weekdays.length - 1) * 2);
    expect(report.gaps.every((gap) => gap.to)).toBe(true);
    expect(report.moves).toEqual([]);
  });

  it('tháng hiện tại đã khóa thì không đưa gợi ý sửa', () => {
    const report = buildWorkloadReport({
      month: new Date(2026, 11, 1),
      doctors: ['Bs. A', 'Bs. B'],
      assignments: { '2026-12-01': { ungTruc: ['Bs. A'] } },
      getDoctorsForDate: () => [],
      now,
    });

    expect(report.locked).toBe(true);
    expect(report.gaps).toEqual([]);
    expect(report.moves).toEqual([]);
  });

  it('người chỉ trực chính được tách riêng', () => {
    const report = buildWorkloadReport({
      month,
      doctors: ['Bs. A', 'Bs. C'],
      assignments: { [key(4)]: { ungTruc: ['Bs. A'] } },
      getDoctorsForDate: (date) => (date.getDate() === 8 ? ['Bs. C'] : []),
      now,
    });

    expect(report.compared.map((row) => row.name)).toEqual(['Bs. A']);
    expect(report.dutyOnly.map((row) => row.name)).toEqual(['Bs. C']);
  });
});
