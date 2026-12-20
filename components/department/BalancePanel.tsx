import React, { useMemo, useState } from 'react';
import type { DepartmentAssignments, DepartmentRole } from '../../types';
import { buildWorkloadReport, SCORING, type WorkloadRow } from '../../utils/workloadBalance';

interface BalancePanelProps {
  currentDate: Date;
  doctors: string[];
  departmentAssignments: Record<string, Partial<DepartmentAssignments>>;
  getDoctorsForDate: (date: Date) => string[] | undefined;
  isHoliday?: (date: Date) => boolean;
  showPkdv?: boolean;
  /** Chỉ truyền cho người có quyền sửa. */
  onApply?: (date: Date, role: DepartmentRole, doctors: string[]) => void;
}

const roleLabels: Record<DepartmentRole, string> = {
  ungTruc: 'Ứng trực',
  pkdk: 'PKĐK',
  pkdv: 'PKDV',
};

const levels = {
  ok: {
    title: 'Cân bằng',
    box: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200',
  },
  warn: {
    title: 'Hơi lệch',
    box: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200',
  },
  high: {
    title: 'Lệch nhiều',
    box: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200',
  },
};

const formatDay = (date: Date) =>
  date.toLocaleDateString('vi-VN', { weekday: 'short', day: 'numeric', month: 'numeric' });

const formatScore = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');

const applyClass =
  'shrink-0 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700';

const BalancePanel: React.FC<BalancePanelProps> = ({
  currentDate,
  doctors,
  departmentAssignments,
  getDoctorsForDate,
  isHoliday,
  showPkdv: pkdvEnabled,
  onApply,
}) => {
  const [includeAll, setIncludeAll] = useState(false);
  const [undo, setUndo] = useState<{
    date: Date;
    role: DepartmentRole;
    previous: string[];
    label: string;
  } | null>(null);

  const report = useMemo(
    () =>
      buildWorkloadReport({
        month: currentDate,
        doctors,
        assignments: departmentAssignments,
        getDoctorsForDate,
        isHoliday,
        includeAll,
        showPkdv: pkdvEnabled,
      }),
    [
      currentDate,
      doctors,
      departmentAssignments,
      getDoctorsForDate,
      isHoliday,
      includeAll,
      pkdvEnabled,
    ],
  );
  const { compared, dutyOnly, average, spread, level, locked, clashes, gaps, moves } = report;

  if (compared.length === 0 && dutyOnly.length === 0) {
    return (
      <p className="px-6 py-4 text-center text-sm text-slate-500 dark:text-slate-400">
        Không có dữ liệu thống kê cho tháng này.
      </p>
    );
  }

  const apply = (date: Date, role: DepartmentRole, next: string[], label: string) => {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    setUndo({ date, role, previous: departmentAssignments[key]?.[role] ?? [], label });
    onApply?.(date, role, next);
  };

  const highest = compared[0];
  const lowest = compared[compared.length - 1];
  const maxScore = Math.max(1, ...compared.map((row) => row.score));
  const showPkdv = compared.some((row) => row.pkdv > 0);
  const above = compared.filter((row) => row.score - average >= 1.5).map((row) => row.name);
  const below = [...compared]
    .reverse()
    .filter((row) => average - row.score >= 1.5)
    .map((row) => row.name);

  const limitedRole = (row: WorkloadRow) => {
    if (row.roles.length === 0) return 'chưa làm việc khoa';
    if (!row.roles.includes('pkdk') && !row.roles.includes('pkdv')) return 'chưa làm PK';
    if (!row.roles.includes('ungTruc')) return 'chưa ứng trực';
    return null;
  };

  return (
    <div className="space-y-4 text-sm text-slate-700 dark:text-slate-200">
      {compared.length > 1 && (
        <div className={`rounded-lg border p-3 ${levels[level].box}`} role="status">
          <p className="text-base font-bold">
            {levels[level].title}: chênh {formatScore(spread)} điểm
          </p>
          <p className="mt-0.5 text-xs">
            Nhiều nhất {highest.name} ({formatScore(highest.score)}đ), ít nhất {lowest.name} (
            {formatScore(lowest.score)}đ). Trung bình {formatScore(average)}đ.
          </p>
        </div>
      )}

      {clashes.length > 0 && (
        <section aria-label="Ca trùng trực">
          <h4 className="font-bold text-rose-700 dark:text-rose-400">
            {clashes.length} ca xếp việc cho người đang trực hoặc ra trực
          </h4>
          <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-700">
            {clashes.slice(0, 5).map((clash) => {
              const label = `${formatDay(clash.date)} · ${roleLabels[clash.role]}: ${clash.from} → ${clash.to}`;
              return (
                <li
                  key={`${clash.date.getDate()}-${clash.role}-${clash.from}`}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <span>
                    {formatDay(clash.date)} · {roleLabels[clash.role]}: {clash.from} ({clash.reason}
                    )
                    {clash.to ? (
                      <>
                        , thay bằng <strong>{clash.to}</strong>
                      </>
                    ) : (
                      !locked && ', không còn ai rảnh để thay'
                    )}
                  </span>
                  {onApply && clash.to && (
                    <button
                      type="button"
                      className={applyClass}
                      onClick={() => apply(clash.date, clash.role, clash.next, label)}
                    >
                      Thay
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {clashes.length > 5 && (
            <p className="mt-1 text-xs text-slate-500">Và {clashes.length - 5} ca nữa.</p>
          )}
        </section>
      )}

      {locked && level !== 'ok' && (
        <section aria-label="Gợi ý cho tháng sau">
          <h4 className="font-bold">Gợi ý bù ở tháng sau</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {below.length > 0 && (
              <li>
                Xếp thêm việc khoa cho <strong>{below.join(', ')}</strong>.
              </li>
            )}
            {above.length > 0 && (
              <li>
                Giảm bớt cho <strong>{above.join(', ')}</strong>.
              </li>
            )}
          </ul>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tháng này đã khóa nên không chuyển việc được. Mở thống kê ở tháng sau để có gợi ý theo
            từng ngày.
          </p>
        </section>
      )}

      {undo && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-100 p-2.5 text-xs dark:bg-slate-700">
          <span>Đã xếp: {undo.label}</span>
          <button
            type="button"
            className="font-bold underline"
            onClick={() => {
              onApply?.(undo.date, undo.role, undo.previous);
              setUndo(null);
            }}
          >
            Hoàn tác
          </button>
        </div>
      )}

      {gaps.length > 0 && (
        <section aria-label="Ngày còn trống">
          <h4 className="font-bold">Còn {gaps.length} chỗ trống</h4>
          <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-700">
            {gaps.slice(0, 5).map((gap) => {
              const label = `${formatDay(gap.date)} · ${roleLabels[gap.role]}: ${gap.to}`;
              return (
                <li
                  key={`${gap.date.getDate()}-${gap.role}`}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <span>
                    {formatDay(gap.date)} · {roleLabels[gap.role]}:{' '}
                    {gap.to ? (
                      <>
                        nên xếp <strong>{gap.to}</strong>
                      </>
                    ) : (
                      'không còn ai rảnh'
                    )}
                  </span>
                  {onApply && gap.to && (
                    <button
                      type="button"
                      className={applyClass}
                      onClick={() => apply(gap.date, gap.role, gap.next, label)}
                    >
                      Xếp
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {gaps.length > 5 && (
            <p className="mt-1 text-xs text-slate-500">
              Và {gaps.length - 5} chỗ nữa, hiện dần khi các chỗ trên đã xếp.
            </p>
          )}
        </section>
      )}

      {moves.length > 0 && (
        <section aria-label="Gợi ý san việc">
          <h4 className="font-bold">Gợi ý san việc</h4>
          <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-700">
            {moves.map((move) => {
              const label = `${formatDay(move.date)} · ${roleLabels[move.role]}: ${move.from} → ${move.to}`;
              return (
                <li key={label} className="flex items-center justify-between gap-3 py-1.5">
                  <span>{label}</span>
                  {onApply && (
                    <button
                      type="button"
                      className={applyClass}
                      onClick={() => apply(move.date, move.role, move.next, label)}
                    >
                      Chuyển
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!locked &&
        level !== 'ok' &&
        clashes.length === 0 &&
        gaps.length === 0 &&
        moves.length === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Không tìm được ngày nào chuyển việc mà không trùng đang trực hoặc ra trực.
          </p>
        )}

      <table className="w-full text-left">
        <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-700 dark:text-slate-300">
          <tr>
            <th scope="col" className="px-3 py-2">
              Bác sĩ
            </th>
            <th scope="col" className="px-1 py-2 text-center">
              Trực
            </th>
            <th scope="col" className="px-1 py-2 text-center">
              Ứng trực
            </th>
            <th scope="col" className="px-1 py-2 text-center">
              PKĐK
            </th>
            {showPkdv && (
              <th scope="col" className="px-1 py-2 text-center">
                PKDV
              </th>
            )}
            <th scope="col" className="w-32 px-2 py-2">
              Điểm
            </th>
            <th scope="col" className="px-2 py-2 text-right">
              So TB
            </th>
          </tr>
        </thead>
        <tbody>
          {compared.map((row) => {
            const difference = Math.round((row.score - average) * 10) / 10;
            const tone =
              level === 'ok' || Math.abs(difference) < 1.5
                ? { bar: 'bg-slate-400', text: 'text-slate-500 dark:text-slate-400' }
                : difference > 0
                  ? { bar: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400' }
                  : { bar: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' };
            const note = limitedRole(row);
            return (
              <tr key={row.name} className="border-b border-slate-200 dark:border-slate-700">
                <th scope="row" className="px-3 py-2 font-semibold">
                  {row.name}
                  {note && (
                    <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {note}
                    </span>
                  )}
                </th>
                <td className="px-1 py-2 text-center">{row.trucChinh}</td>
                <td className="px-1 py-2 text-center">{row.ungTruc}</td>
                <td className="px-1 py-2 text-center">{row.pkdk}</td>
                {showPkdv && <td className="px-1 py-2 text-center">{row.pkdv}</td>}
                <td className="px-2 py-2">
                  <div className="font-bold">{formatScore(row.score)}</div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-700" aria-hidden>
                    <div
                      className={`h-full rounded-full ${tone.bar}`}
                      style={{ width: `${(row.score / maxScore) * 100}%` }}
                    />
                  </div>
                </td>
                <td className={`px-2 py-2 text-right font-bold ${tone.text}`}>
                  {difference > 0 ? '+' : ''}
                  {formatScore(difference)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {(dutyOnly.length > 0 || includeAll) && (
        <div className="rounded-lg border border-dashed border-slate-300 p-3 text-xs dark:border-slate-600">
          {dutyOnly.length > 0 && (
            <p className="mb-1.5">
              <strong>Chỉ trực chính, chưa đưa vào so sánh:</strong>{' '}
              {dutyOnly.map((row) => `${row.name} (${formatScore(row.score)}đ)`).join(', ')}
            </p>
          )}
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeAll}
              onChange={(event) => setIncludeAll(event.target.checked)}
            />
            Tính cả người chỉ trực chính
          </label>
        </div>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Điểm: trực chính {formatScore(SCORING.trucChinh)}, ứng trực {formatScore(SCORING.ungTruc)},
        phòng khám {formatScore(SCORING.pkdk)}. Trực chính giữ nguyên; gợi ý tránh người đang trực
        hoặc ra trực, và chỉ giao việc người đó đã từng làm.
      </p>
    </div>
  );
};

export default BalancePanel;
