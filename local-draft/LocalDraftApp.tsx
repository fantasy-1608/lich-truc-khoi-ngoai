/* Local extension of the existing roster surface (Operate).
 * Keep the monthly grid, Roster Sans and DESIGN.md tokens. The explicit review
 * table is the boundary between local work and a selected, atomic month sync.
 * First viewport: local status + month controls + the real department calendar.
 * No production entry, global settings, automatic remote saves or new visual identity.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DepartmentDayCell from '../components/department/DepartmentDayCell';
import AssignmentPopover from '../components/department/AssignmentPopover';
import { useDepartmentCalendarGrid } from '../hooks/useDepartmentCalendarGrid';
import { dateKey, resolveDay, rosterAt } from '../utils/rotation';
import type { Doctor, DepartmentRole, RotationConfig, RotationRoster } from '../types';
import { changesFor, roleLabels, vietnamMonth, type Draft, type Review } from './model';

type Editing = { date: Date; role: DepartmentRole; target: HTMLElement };
let sessionToken = '';
async function api<T>(route: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/api/local-draft/${route}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Local-Draft': '1',
      ...(body
        ? {
            'Content-Type': 'application/json',
            'X-Local-Draft-Token': sessionToken,
          }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Không kết nối được công cụ local.');
  return result as T;
}
const formatNames = (names?: string[]) =>
  names === undefined ? 'Chưa phân công' : names.length ? names.join(', ') : 'Để trống';
const timeLabel = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

export default function LocalDraftApp() {
  const [month, setMonth] = useState(vietnamMonth);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [project, setProject] = useState('');
  const [sessionReady, setSessionReady] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<{ token: string; project: string }>('session')
      .then((result) => {
        if (cancelled) return;
        sessionToken = result.token;
        setProject(result.project);
        setSessionReady(true);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err.message));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    setDraft(null);
    setReview(null);
    setSelected([]);
    setEditing(null);
    setNotice('');
    setError('');
    setBusy(true);
    busyRef.current = true;
    api<Draft>('open', { month })
      .then((result) => {
        if (!cancelled) setDraft(result);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err.message));
      })
      .finally(() => {
        if (!cancelled) {
          setBusy(false);
          busyRef.current = false;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [month, sessionReady, reload]);

  const act = async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không hoàn tất thao tác.');
      setReview(null);
      setSelected([]);
      // The server may have persisted a pending operation before a network error.
      try {
        setDraft(await api<Draft>('open', { month }));
      } catch {
        /* keep visible draft */
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const applyDraft = (next: Draft) => {
    setDraft(next);
    setReview(null);
    setSelected([]);
  };
  const currentDate = useMemo(
    () => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1),
    [month],
  );
  const grid = useDepartmentCalendarGrid(currentDate);
  const config = useMemo((): RotationConfig | null => {
    if (!draft) return null;
    const completeRoster = (value: unknown): value is RotationRoster => {
      const r = value as RotationRoster | null;
      return (
        !!r &&
        Array.isArray(r.doctors) &&
        Array.isArray(r.tours) &&
        Array.isArray(r.tourOrder) &&
        !!r.holidaySchedule &&
        !!r.holidaySchedule.doctorOverrides
      );
    };
    if (draft.base.rotationConfig) {
      const candidate = draft.base.rotationConfig as RotationConfig;
      return completeRoster(candidate.baseline) &&
        Array.isArray(candidate.versions) &&
        candidate.versions.every((v) => completeRoster(v.roster))
        ? candidate
        : null;
    }
    if (
      !Array.isArray(draft.base.doctors) ||
      !Array.isArray(draft.base.tours) ||
      !Array.isArray(draft.base.tourOrder)
    )
      return null;
    return completeRoster(draft.base) ? { baseline: draft.base, versions: [] } : null;
  }, [draft]);
  const roster = config
    ? rosterAt(config, dateKey(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0)))
    : null;
  const doctors: Doctor[] = roster?.doctors ?? [];
  const assignments = draft?.working.departmentAssignments ?? {};
  const getDoctorsForDate = useCallback(
    (date: Date): string[] | undefined => {
      const key = dateKey(date);
      if (!draft || !config || !key.startsWith(month + '-')) return undefined;
      const data = draft.working;
      const today = new Date();
      if (
        date < new Date(today.getFullYear(), today.getMonth(), 1) &&
        !(config.baselineEffectiveDate && key >= config.baselineEffectiveDate) &&
        !(data.scheduleSnapshots as Record<string, unknown> | undefined)?.[key] &&
        !(data.doctorOverrides as Record<string, unknown> | undefined)?.[key] &&
        !config.baseline.holidaySchedule?.doctorOverrides[key]
      )
        return undefined;
      const resolved = resolveDay(key, config, data);
      return resolved.doctors.length ? resolved.doctors : undefined;
    },
    [draft, config, month],
  );
  const dirtyCount = draft ? changesFor(draft).length : 0;
  const changeMonth = (offset: number) => {
    const d = new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1);
    setMonth(dateKey(d).slice(0, 7));
  };
  const openEditor = (event: React.MouseEvent, date: Date, role: DepartmentRole) => {
    if (
      !draft ||
      busyRef.current ||
      draft.pendingSnapshot ||
      !dateKey(date).startsWith(month + '-')
    )
      return;
    setEditing({ date, role, target: event.currentTarget as HTMLElement });
  };
  const compare = () =>
    act(async () => {
      if (!draft) return;
      const result = await api<Review>('review', { month, revision: draft.revision });
      setReview(result);
      setSelected([]);
      setNotice(
        result.changes.length
          ? 'Đã đọc bản online mới nhất. Chọn các ô muốn đồng bộ bên dưới.'
          : 'Nháp chưa có thay đổi cần đồng bộ.',
      );
    });
  const sync = () =>
    act(async () => {
      if (!draft || !review) return;
      const result = await api<{ draft: Draft; snapshotId?: string }>('sync', {
        month,
        revision: draft.revision,
        reviewId: review.id,
        selectedIds: selected,
        email,
        confirm: 'sync-selected-month',
      });
      applyDraft(result.draft);
      setNotice(
        result.snapshotId
          ? `Đã xác nhận ${selected.length} ô trên Supabase. Snapshot: ${result.snapshotId}. Các ô chưa chọn vẫn ở nháp.`
          : 'Các ô đã có đúng nội dung trên online. Đã cập nhật trạng thái nháp.',
      );
    });
  const exportDraft = () => {
    if (!draft) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `nhap-hoat-dong-khoa-${month}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="ui-redesign local-draft-app">
      <main className="draft-main" aria-busy={busy}>
        <header className="draft-heading">
          <div>
            <h1>Hoạt động khoa · Nháp local</h1>
            <p>Sửa tháng đã khóa trên máy. Mỗi lần lưu chỉ ghi nháp local.</p>
          </div>
          <button className="draft-button" onClick={exportDraft} disabled={!draft || busy}>
            Tải bản nháp
          </button>
        </header>
        <div className="draft-status" role="status" aria-live="polite">
          {busy
            ? 'Đang xử lý…'
            : draft
              ? `Đã lưu local lúc ${timeLabel(draft.savedAt)} · ${dirtyCount} ô thay đổi`
              : 'Chưa mở được nháp.'}
        </div>
        <p className="draft-explanation">
          Online chỉ thay đổi khi bấm <strong>Đồng bộ lên Supabase</strong> sau khi so sánh và chọn
          ô. Nháp, các lần lưu và snapshot được giữ trong thư mục riêng trên máy.
        </p>
        {error && (
          <p className="draft-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="draft-notice" role="status">
            {notice}
          </p>
        )}
        <nav className="draft-toolbar" aria-label="Chọn tháng và quản lý nháp">
          <button className="draft-button" onClick={() => changeMonth(-1)} disabled={busy}>
            Tháng trước
          </button>
          <label className="draft-field">
            Tháng
            <input
              type="month"
              min="2025-10"
              value={month}
              disabled={busy}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
            />
          </label>
          <button className="draft-button" onClick={() => changeMonth(1)} disabled={busy}>
            Tháng sau
          </button>
          <button
            className="draft-button"
            disabled={busy || !sessionReady}
            onClick={() => setReload((v) => v + 1)}
          >
            Tải lại nháp local
          </button>
          <button
            className="draft-button draft-primary"
            disabled={busy || !draft || !!draft.pendingSnapshot}
            onClick={compare}
          >
            So sánh với online
          </button>
        </nav>
        {draft?.pendingSnapshot && (
          <section className="draft-warning">
            <p>Lần đồng bộ trước chưa rõ kết quả. Nháp đã được giữ; tạm khóa sửa và đồng bộ.</p>
            <button
              className="draft-button"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  applyDraft(await api<Draft>('recover', { month }));
                  setNotice('Đã kiểm tra lần đồng bộ trước. Hãy so sánh lại trước khi tiếp tục.');
                })
              }
            >
              Kiểm tra lần đồng bộ trước
            </button>
          </section>
        )}
        {review && (
          <section className="draft-review" aria-labelledby="review-title">
            <h2 id="review-title">Chọn thay đổi để đồng bộ · {month}</h2>
            <p>
              So sánh lúc {timeLabel(review.createdAt)}. Chỉ các ô được tích chọn sẽ được ghi. Mỗi
              lần đồng bộ áp dụng một tháng.
            </p>
            {review.blockedReason && (
              <p className="draft-warning" role="status">
                {review.blockedReason}
              </p>
            )}
            <div
              className="draft-table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Bảng so sánh có thể cuộn ngang"
            >
              <table className="draft-diff">
                <caption>Bản gốc khi mở nháp, nháp hiện tại và dữ liệu online mới nhất</caption>
                <thead>
                  <tr>
                    <th scope="col">Chọn / Ngày</th>
                    <th scope="col">Vai trò</th>
                    <th scope="col">Bản gốc</th>
                    <th scope="col">Nháp local</th>
                    <th scope="col">Online hiện tại</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {review.changes.map((change) => (
                    <tr key={change.id}>
                      <td>
                        <label className="draft-selection">
                          <input
                            type="checkbox"
                            disabled={busy || change.status === 'conflict'}
                            checked={selected.includes(change.id)}
                            onChange={(e) =>
                              setSelected((values) =>
                                e.target.checked
                                  ? [...values, change.id]
                                  : values.filter((v) => v !== change.id),
                              )
                            }
                          />
                          {change.date}
                        </label>
                      </td>
                      <th scope="row">{roleLabels[change.role]}</th>
                      <td>{formatNames(change.before)}</td>
                      <td>{formatNames(change.after)}</td>
                      <td>{formatNames(change.remote)}</td>
                      <td>
                        {change.status === 'conflict'
                          ? 'Xung đột'
                          : change.status === 'already-applied'
                            ? 'Đã có trên online'
                            : 'Có thể đồng bộ'}
                        {change.status === 'conflict' && (
                          <button
                            className="draft-button"
                            disabled={busy}
                            onClick={() =>
                              act(async () => {
                                if (!draft) return;
                                applyDraft(
                                  await api<Draft>('keep-online', {
                                    month,
                                    revision: draft.revision,
                                    reviewId: review.id,
                                    id: change.id,
                                  }),
                                );
                                setNotice(
                                  'Đã giữ nội dung online cho ô này ở nháp local. Hãy so sánh lại.',
                                );
                              })
                            }
                          >
                            Giữ bản online cho ô này
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!review.changes.length && <p>Không có thay đổi cần đồng bộ.</p>}
            <div className="draft-sync-controls">
              <label className="draft-field">
                Email người quản lý lịch
                <input
                  type="email"
                  autoComplete="off"
                  value={email}
                  disabled={busy}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Nhập email được cấp quyền"
                />
              </label>
              <button
                className="draft-button draft-primary"
                disabled={
                  busy ||
                  !selected.length ||
                  (!review.canSync &&
                    review.changes.some(
                      (c) => selected.includes(c.id) && c.status !== 'already-applied',
                    )) ||
                  (!email.trim() &&
                    review.changes.some(
                      (c) => selected.includes(c.id) && c.status !== 'already-applied',
                    ))
                }
                onClick={sync}
              >
                Đồng bộ lên Supabase ({selected.length} ô)
              </button>
            </div>
            <p className="draft-explanation">
              Ô xung đột cần giữ bản online hoặc sửa nháp trùng nội dung mong muốn rồi so sánh lại.
              Công cụ kiểm tra lại online trước khi ghi và lưu snapshot trước mỗi lần gửi.
            </p>
          </section>
        )}
        {draft && (
          <section aria-label={`Lịch hoạt động khoa tháng ${month}`}>
            <h2 className="draft-calendar-title">
              Tháng {currentDate.getMonth() + 1}, {currentDate.getFullYear()} · chỉnh sửa local
            </h2>
            {!config && (
              <p className="draft-warning">
                Cấu hình tua thiếu dữ liệu; không tính lại trực chính từ mặc định.
              </p>
            )}
            <p className="draft-explanation">
              Bấm tên hoặc dấu cộng để phân công. Bản local cho phép sửa tháng cũ. Trực chính dùng
              dữ liệu gốc đã lưu cùng nháp; cảnh báo chỉ có dữ liệu của tháng đang mở.
            </p>
            <div className="draft-calendar-desktop">
              <div className="draft-weekdays">
                {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="draft-calendar-grid">
                {grid.map((day) => (
                  <DepartmentDayCell
                    key={dateKey(day.date)}
                    day={day}
                    assignments={assignments[dateKey(day.date)]}
                    onCallDoctors={getDoctorsForDate(day.date)}
                    showPkdv={draft.base.showPkdv !== false}
                    onOpenEditor={openEditor}
                  />
                ))}
              </div>
            </div>
            <div className="draft-calendar-mobile">
              {grid
                .filter((day) => day.isCurrentMonth)
                .map((day) => (
                  <DepartmentDayCell
                    key={dateKey(day.date)}
                    day={day}
                    assignments={assignments[dateKey(day.date)]}
                    onCallDoctors={getDoctorsForDate(day.date)}
                    showPkdv={draft.base.showPkdv !== false}
                    onOpenEditor={openEditor}
                    variant="list"
                  />
                ))}
            </div>
          </section>
        )}
        <footer className="draft-explanation">
          Dự án dữ liệu: {project || 'Đang kết nối…'} · Chỉ Hoạt động khoa; không đổi tua, trực
          chính, lịch lễ hoặc cài đặt chung.
        </footer>
        {editing && draft && (
          <AssignmentPopover
            editingState={editing}
            assignmentDoctors={doctors.filter((d) => d.isCtch).map((d) => d.name)}
            getDoctorsForDate={getDoctorsForDate}
            departmentAssignments={assignments}
            onCancel={() => setEditing(null)}
            onSave={(names) => {
              const cellEditing = editing;
              setEditing(null);
              void act(async () => {
                applyDraft(
                  await api<Draft>('edit', {
                    month,
                    revision: draft.revision,
                    date: dateKey(cellEditing.date),
                    role: cellEditing.role,
                    names,
                  }),
                );
                setNotice('Đã lưu phân công vào nháp local.');
              });
            }}
          />
        )}
      </main>
    </div>
  );
}
