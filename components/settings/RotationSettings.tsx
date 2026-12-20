import React, { useEffect, useRef, useState } from 'react';
import { RotationConfig, RotationRoster, RotationVersion } from '../../types';
import {
  loadBaseScheduleData,
  loadMonthScheduleData,
  ScheduleMonthStorageData,
} from '../../services/scheduleStorage';
import {
  addDays,
  canonicalJson,
  dateKey,
  earliestRotationDate,
  nextCycleMonth,
  parseDate,
  previewRotation,
  rosterAt,
  RotationPreview,
  RotationWarning,
  swapPreceding,
  tourLabel,
  validDate,
  validateRoster,
} from '../../utils/rotation';
import TourBoard from './TourBoard';
import DoctorManager from './DoctorManager';
import RotationDatePicker from './RotationDatePicker';

interface Props {
  config: RotationConfig;
  canWrite: boolean;
  onApply: (
    v: RotationVersion,
    base: string | null,
    months: Record<string, string | null>,
    data: ScheduleMonthStorageData,
  ) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Nội dung mục “Khác” (hiển thị, sao lưu). */
  children?: React.ReactNode;
}
type Kind = 'members' | 'swap';
type Section = 'members' | 'doctors' | 'swap' | 'other';
const kindOf = (section: Section): Kind => (section === 'swap' ? 'swap' : 'members');
interface Prepared {
  version: RotationVersion;
  preview: RotationPreview;
  base: string | null;
  months: Record<string, string | null>;
  data: ScheduleMonthStorageData;
  fingerprint: string;
  suggestions: { date: string; risks: number }[];
}
const displayDate = (s: string) => parseDate(s).toLocaleDateString('vi-VN');
const monthLabel = (month: string) => `tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`;
const errorMessage = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === 'object' && e !== null && 'message' in e
      ? String(e.message)
      : 'Không đọc/lưu được dữ liệu. Hãy thử xem trước lại.';
const warningLabel: Record<RotationWarning['kind'], string> = {
  consecutive: 'Trực hai ngày liên tiếp',
  recovery: 'Mới ra trực: chỉ nghỉ 1 ngày',
  saturday: 'Hai thứ 7 liên tiếp',
  sunday: 'Hai chủ nhật liên tiếp',
  weekend: 'Hai cuối tuần liền nhau',
};
const orderText = (roster: RotationRoster) =>
  roster.tourOrder.map((id) => tourLabel(roster, id)).join(' → ');
const DEFAULT_PIVOT_NAME = 'Bs. Tiến';

function memberChanges(before: RotationRoster, after: RotationRoster) {
  // So theo mã bác sĩ: sửa tên không phải là thêm người hay bớt người.
  const nameIn = (r: RotationRoster, id: string) =>
    r.doctors.find((d) => d.id === id)?.name || 'Chưa chọn';
  const tourChanges = before.tourOrder.flatMap((id) => {
    const a = before.tours.find((t) => t.id === id);
    const b = after.tours.find((t) => t.id === id);
    if (!a || !b) return [];
    const added = b.doctorIds.filter((d) => !a.doctorIds.includes(d)).map((d) => nameIn(after, d)),
      removed = a.doctorIds.filter((d) => !b.doctorIds.includes(d)).map((d) => nameIn(before, d));
    const relabeled =
      tourLabel(before, id) !== tourLabel(after, id) &&
      (a.name !== b.name || a.doctorIds[0] !== b.doctorIds[0]);
    const parts = [
      added.length ? `thêm ${added.join(', ')}` : '',
      removed.length ? `bớt ${removed.join(', ')}` : '',
      !added.length && !removed.length && a.doctorIds.join() !== b.doctorIds.join()
        ? 'đổi thứ tự trong tua'
        : '',
      relabeled ? `đổi tên tua thành ${tourLabel(after, id)}` : '',
    ].filter(Boolean);
    return parts.length ? [`Tua ${tourLabel(before, id)}: ${parts.join('; ')}`] : [];
  });
  const listChanges = [
    ...after.doctors.flatMap((d) => {
      const old = before.doctors.find((o) => o.id === d.id);
      if (!old) return [`Thêm vào danh sách: ${d.name}`];
      return [
        old.name !== d.name ? `Sửa tên: ${old.name} → ${d.name}` : '',
        old.isCtch !== d.isCtch
          ? `${d.name}: ${d.isCtch ? 'đánh dấu' : 'bỏ đánh dấu'} Khoa CTCH`
          : '',
      ].filter(Boolean);
    }),
    ...before.doctors
      .filter((o) => !after.doctors.some((d) => d.id === o.id))
      .map((o) => `Bỏ khỏi danh sách: ${o.name}`),
  ];
  return [...tourChanges, ...listChanges];
}

export default function RotationSettings({
  config,
  canWrite,
  onApply,
  onDirtyChange,
  children,
}: Props) {
  const [section, setSection] = useState<Section>('members');
  const kind = kindOf(section);
  const today = dateKey(new Date());
  const earliest = earliestRotationDate();
  const last = config.versions.at(-1);
  const minFor = (k: Kind) =>
    last
      ? [earliest, k === 'members' ? last.effectiveDate : addDays(last.effectiveDate, 1)]
          .sort()
          .at(-1)!
      : earliest;
  const minDate = minFor(kind);
  const lastSwap = [...config.versions].reverse().find((v) => v.kind === 'swap');
  // Thứ tự tua ở cấu hình nền đã gồm kỳ xoay của chính tháng đó, nên kỳ tới là 3 tháng sau.
  const lastCycle = lastSwap?.cycleMonth ?? config.baselineEffectiveDate?.slice(0, 7);
  const plannedCycle = lastCycle ? nextCycleMonth(lastCycle) : minDate.slice(0, 7);
  const pendingSwap = config.versions.find((v) => v.kind === 'swap' && v.effectiveDate > today);

  const [pickedDates, setPickedDates] = useState<Record<Kind, string>>({ members: '', swap: '' });
  const effectiveDate =
    pickedDates[kind] ||
    (kind === 'swap' ? [`${plannedCycle}-01`, minDate].sort().at(-1)! : minDate);
  const current = rosterAt(config, effectiveDate);

  const [draft, setDraft] = useState<RotationRoster | null>(null);
  const membersRoster = rosterAt(config, pickedDates.members || minFor('members'));
  // Sửa thành viên không đổi thứ tự tua: bản nháp luôn theo thứ tự đang có (kể cả vừa lưu xoay tua).
  const dirty =
    draft !== null &&
    canonicalJson({ ...draft, tourOrder: membersRoster.tourOrder }) !==
      canonicalJson(membersRoster);
  const roster = draft ? { ...draft, tourOrder: current.tourOrder } : current;

  const [selectedPivot, setPivot] = useState('');
  const isDefaultPivot = (id: string) => {
    const first = current.tours.find((t) => t.id === id)?.doctorIds[0];
    return (
      tourLabel(current, id) === DEFAULT_PIVOT_NAME ||
      current.doctors.find((d) => d.id === first)?.name === DEFAULT_PIVOT_NAME
    );
  };
  const fixedPivot =
    current.tourOrder.find((id) => id === lastSwap?.pivotTourId) ??
    current.tourOrder.find(isDefaultPivot);
  const pivot = fixedPivot ?? selectedPivot;
  let swapped: ReturnType<typeof swapPreceding> | null = null;
  try {
    swapped = swapPreceding(current.tourOrder, pivot);
  } catch {
    swapped = null;
  }
  const proposal: RotationRoster =
    kind === 'swap' && swapped ? { ...current, tourOrder: swapped.order } : roster;

  const [planNext, setPlanNext] = useState(false);
  const [saved, setSaved] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exception, setException] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const generation = useRef(0);
  const fingerprint = JSON.stringify({
    config,
    effectiveDate,
    kind,
    proposal,
    pivot,
    plannedCycle,
  });
  const ready = prepared?.fingerprint === fingerprint ? prepared : null;
  const consecutive = ready?.preview.warnings.filter((w) => w.kind === 'consecutive').length ?? 0;
  const otherWarnings = (ready?.preview.warnings.length ?? 0) - consecutive;
  const swapWaiting = kind === 'swap' && !!pendingSwap && !planNext;
  // Sau khi lưu thì không tự mở sẵn một lần đổi nữa, tránh bấm Áp dụng hai lần.
  const wantsPreview = !saved && !swapWaiting && (kind === 'swap' ? !!swapped : dirty);

  const invalidate = () => {
    generation.current++;
    setPrepared(null);
    setStatus('');
    setLoading(false);
    setConfirmed(false);
    setException(false);
    setReason('');
    setPinConfirmed(false);
  };
  const touch = () => {
    invalidate();
    setSaved(false);
  };
  const changeRoster = (f: (r: RotationRoster) => RotationRoster) => {
    touch();
    setDraft(f(roster));
  };
  const pickDate = (date: string) => {
    touch();
    setPickedDates((d) => ({ ...d, [kind]: date }));
  };

  async function prepare() {
    invalidate();
    const token = generation.current;
    const date = effectiveDate;
    setLoading(true);
    setStatus('Đang đọc dữ liệu online để xem trước…');
    try {
      if (!validDate(date) || date < minDate)
        throw Error(`Chọn ngày từ ${displayDate(minDate)}. Tháng đã chốt giữ nguyên.`);
      if (kind === 'swap' && !swapped) throw Error('Chọn tua mốc; cần đúng 4 tua.');
      validateRoster(proposal);
      if (proposal.doctors.some((d) => !d.name.trim()))
        throw Error('Có bác sĩ chưa có tên. Hãy điền tên trong mục Danh sách bác sĩ.');
      if (kind === 'members' && canonicalJson(proposal) === canonicalJson(current))
        throw Error('Chưa có thay đổi thành viên hoặc tên tua.');
      const base = await loadBaseScheduleData();
      if (!base.data) throw Error('Không đọc được cấu hình gốc; chưa thể xem trước.');
      const live: RotationConfig = base.data.rotationConfig ?? {
        baseline: {
          doctors: base.data.doctors ?? [],
          tours: base.data.tours ?? [],
          tourOrder: base.data.tourOrder ?? [],
          rotationStartDate: base.data.rotationStartDate ?? null,
          holidaySchedule: base.data.holidaySchedule ?? {
            startDate: null,
            endDate: null,
            doctorOverrides: {},
          },
        },
        versions: [],
      };
      if (canonicalJson(live) !== canonicalJson(config))
        throw Error('Cấu hình trên máy chủ đã thay đổi. Hãy tải lại trang trước khi xem trước.');
      const first = addDays(date, -28),
        end = addDays(date, 28);
      const files = new Set<string>();
      for (let k = first; k <= end; k = addDays(k, 1))
        files.add(`schedule_${k.slice(0, 4)}_${k.slice(5, 7)}.json`);
      const months: Record<string, string | null> = {};
      const data: ScheduleMonthStorageData = {
        scheduleSnapshots: {},
        doctorOverrides: {},
        tourOverrides: {},
      };
      const records = await Promise.all(
        [...files].map(async (f) => ({ f, record: await loadMonthScheduleData(f) })),
      );
      for (const { f, record } of records) {
        months[f.slice(9, 13) + '-' + f.slice(14, 16)] = record.updatedAt;
        for (const key of ['scheduleSnapshots', 'doctorOverrides', 'tourOverrides'] as const)
          Object.assign(data[key]!, record.data?.[key]);
      }
      const version: RotationVersion = {
        id: crypto.randomUUID(),
        effectiveDate: date,
        kind,
        roster: proposal,
        pivotTourId: kind === 'swap' ? pivot : undefined,
        partnerTourId: kind === 'swap' ? swapped?.partner : undefined,
        createdAt: new Date().toISOString(),
        createdBy: '',
        cycleMonth: kind === 'swap' ? plannedCycle : (last?.cycleMonth ?? date.slice(0, 7)),
      };
      const preview = previewRotation(config, version, data);
      const suggestions: Prepared['suggestions'] = [];
      if (kind === 'swap' && preview.warnings.some((w) => w.kind === 'consecutive')) {
        for (let n = -7; n <= 7; n++) {
          const candidate = addDays(date, n);
          if (n === 0 || candidate < minDate) continue;
          const p = previewRotation(config, { ...version, effectiveDate: candidate }, data);
          if (!p.warnings.some((w) => w.kind === 'consecutive'))
            suggestions.push({
              date: candidate,
              risks: p.warnings.filter((w) => ['saturday', 'sunday', 'weekend'].includes(w.kind))
                .length,
            });
        }
        const distance = (s: string) =>
          Math.abs(parseDate(s).getTime() - parseDate(date).getTime());
        suggestions.sort((a, b) => a.risks - b.risks || distance(a.date) - distance(b.date));
      }
      if (token !== generation.current) return;
      setPrepared({
        version,
        preview,
        base: base.updatedAt,
        months,
        data,
        fingerprint,
        suggestions: suggestions.slice(0, 3),
      });
      setStatus('Đã xem trước từ dữ liệu online. Chưa ghi thay đổi.');
    } catch (e) {
      if (token === generation.current) setStatus(errorMessage(e));
    } finally {
      if (token === generation.current) setLoading(false);
    }
  }

  const prepareRef = useRef(prepare);
  useEffect(() => {
    prepareRef.current = prepare;
  });
  useEffect(() => {
    if (!wantsPreview) return;
    const timer = setTimeout(() => void prepareRef.current(), kind === 'swap' ? 0 : 500);
    return () => clearTimeout(timer);
  }, [fingerprint, wantsPreview, kind]);

  useEffect(() => {
    onDirtyChange?.(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      onDirtyChange?.(false);
    };
  }, [dirty, onDirtyChange]);

  async function apply() {
    if (!ready || !canWrite || busy) return;
    if (consecutive && (!exception || !reason.trim() || !confirmed)) {
      setStatus('Cần lý do và xác nhận ngoại lệ cho trực liên tiếp.');
      return;
    }
    if (ready.preview.pinnedDates.length && !pinConfirmed) {
      setStatus('Hãy xác nhận giữ nguyên các ngày đã phân công riêng.');
      return;
    }
    setBusy(true);
    setStatus('Đang lưu phiên bản và kiểm tra dữ liệu online…');
    try {
      await onApply(
        { ...ready.version, exceptionReason: consecutive ? reason.trim() : undefined },
        ready.base,
        ready.months,
        ready.data,
      );
      invalidate();
      setSaved(true);
      setPlanNext(false);
      if (kind === 'members') setDraft(null);
      setPickedDates((d) => ({ ...d, [kind]: '' }));
      setStatus('Đã lưu online và đọc lại phiên bản thành công.');
    } catch (e) {
      setPrepared(null);
      setStatus(errorMessage(e) + ' Hãy xem trước lại.');
    } finally {
      setBusy(false);
    }
  }

  const activeRoster = rosterAt(config, today);
  const upcoming = [
    ...new Map(
      config.versions.filter((v) => v.effectiveDate > today).map((v) => [v.effectiveDate, v]),
    ).values(),
  ];
  const partnerName = swapped ? tourLabel(current, swapped.partner) : '';
  const goTo = (next: Section) => {
    if (kindOf(next) !== kind) touch();
    setSection(next);
  };
  const tabs: { id: Section; label: string; hint?: string }[] = [
    { id: 'members', label: 'Thành viên tua' },
    { id: 'doctors', label: 'Danh sách bác sĩ' },
    { id: 'swap', label: 'Xoay tua 3 tháng', hint: `Kỳ tới ${monthLabel(plannedCycle).slice(6)}` },
    { id: 'other', label: 'Khác' },
  ];

  return (
    <section className="rotation-settings" aria-label="Cài đặt tua trực">
      <nav className="settings-tabs" aria-label="Mục cài đặt">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={section === tab.id}
            disabled={busy}
            onClick={() => goTo(tab.id)}
          >
            {tab.label}
            {tab.hint && <small>{tab.hint}</small>}
          </button>
        ))}
      </nav>

      {section === 'other' ? (
        <>
          {children}
          <details className="rotation-history">
            <summary>Lịch sử thay đổi ({config.versions.length})</summary>
            {!config.versions.length ? (
              <p>Chưa có thay đổi nào.</p>
            ) : (
              <ol>
                {[...config.versions].reverse().map((v) => (
                  <li key={v.id}>
                    <strong>
                      Từ {displayDate(v.effectiveDate)} ·{' '}
                      {v.kind === 'swap' ? 'Xoay tua' : 'Đổi người trong tua'}
                    </strong>
                    <p>{orderText(v.roster)}</p>
                    <small>
                      Lưu {new Date(v.createdAt).toLocaleString('vi-VN')} · {v.createdBy}
                    </small>
                    {v.exceptionReason && <p>Ngoại lệ: {v.exceptionReason}</p>}
                  </li>
                ))}
              </ol>
            )}
          </details>
        </>
      ) : (
        <div className="settings-layout">
          <fieldset disabled={busy} className="rotation-panel">
            <legend className="sr-only">{tabs.find((t) => t.id === section)!.label}</legend>
            {section !== 'swap' && !!upcoming.length && (
              <p className="rotation-notice">
                Đang xem danh sách đã lưu cho ngày {displayDate(upcoming.at(-1)!.effectiveDate)} trở
                đi. Lịch hôm nay vẫn theo danh sách cũ.
              </p>
            )}
            {section === 'members' && (
              <TourBoard roster={roster} original={current} onChange={changeRoster} />
            )}
            {section === 'doctors' && (
              <DoctorManager
                roster={roster}
                onAddDoctor={(name, isCtch) =>
                  changeRoster((r) => ({
                    ...r,
                    doctors: [...r.doctors, { id: crypto.randomUUID(), name, isCtch }],
                  }))
                }
                onRemoveDoctor={(id) =>
                  changeRoster((r) => ({ ...r, doctors: r.doctors.filter((d) => d.id !== id) }))
                }
                onUpdateDoctor={(id, updates) =>
                  changeRoster((r) => ({
                    ...r,
                    doctors: r.doctors.map((d) => (d.id === id ? { ...d, ...updates } : d)),
                  }))
                }
              />
            )}
            {section === 'swap' && (
              <>
                <p className="rotation-note">Đang áp dụng: {orderText(activeRoster)}</p>
                {swapWaiting ? (
                  <>
                    <p>
                      Đã lưu lần xoay từ <strong>{displayDate(pendingSwap!.effectiveDate)}</strong>.
                      Chưa cần làm gì thêm.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        touch();
                        setPlanNext(true);
                      }}
                    >
                      Lên lịch luôn kỳ sau ({monthLabel(plannedCycle)})
                    </button>
                  </>
                ) : (
                  <>
                    {!fixedPivot && (
                      <label>
                        Tua đổi chỗ với tua đứng trước
                        <select
                          value={selectedPivot}
                          onChange={(e) => {
                            touch();
                            setPivot(e.target.value);
                          }}
                        >
                          <option value="">Chọn tua</option>
                          {current.tourOrder.map((id) => (
                            <option value={id} key={id}>
                              {tourLabel(current, id)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {swapped && (
                      <div className="rotation-upcoming" aria-label="Kỳ xoay tới">
                        <span>Kỳ {monthLabel(plannedCycle)}</span>
                        <strong>
                          {tourLabel(current, pivot)} đổi lượt với {partnerName}
                        </strong>
                        <p>Trước: {orderText(current)}</p>
                        <p>Sau: {orderText(proposal)}</p>
                      </div>
                    )}
                    {plannedCycle < minDate.slice(0, 7) && (
                      <p className="rotation-note">
                        Kỳ này đã tới hạn nhưng chưa lưu; sớm nhất áp dụng từ {displayDate(minDate)}
                        .
                      </p>
                    )}
                  </>
                )}
              </>
            )}
          </fieldset>

          <aside className="settings-review" aria-label="Xem lại và áp dụng">
            {swapWaiting ? (
              <p className="rotation-note">Không có gì chờ áp dụng.</p>
            ) : (
              <>
                <h4>{kind === 'swap' ? 'Áp dụng xoay tua' : 'Thay đổi của bạn'}</h4>
                {kind === 'members' && !dirty && !status && (
                  <p className="rotation-note">Chưa sửa gì. Sửa xong, tóm tắt sẽ hiện ở đây.</p>
                )}
                <fieldset disabled={busy}>
                  <legend className="sr-only">Ngày áp dụng</legend>
                  <RotationDatePicker
                    key={kind}
                    value={effectiveDate}
                    min={minDate}
                    initialMonth={effectiveDate.slice(0, 7)}
                    onChange={pickDate}
                  />
                </fieldset>
                {minDate > earliest && kind === 'members' && (
                  <p className="rotation-note">
                    Đã có thay đổi lưu từ {displayDate(minDate)}, nên chỉ sửa được từ ngày đó trở
                    đi.
                  </p>
                )}
                <p role="status" aria-live="polite" className="rotation-feedback">
                  {status || (!canWrite ? 'Chỉ xem. Mở khóa để áp dụng.' : '')}
                </p>
                {wantsPreview && !ready && !loading && !busy && status && (
                  <button type="button" onClick={() => void prepare()}>
                    Xem trước lại
                  </button>
                )}
              </>
            )}

            {ready && !swapWaiting && (
              <div className="rotation-preview">
                <ul className="rotation-outcome">
                  {kind === 'swap' ? (
                    <li>
                      Đổi {tourLabel(current, pivot)} với {partnerName} từ{' '}
                      {displayDate(effectiveDate)}.
                    </li>
                  ) : (
                    memberChanges(current, proposal).map((line) => <li key={line}>{line}</li>)
                  )}
                  <li className={consecutive ? 'rotation-bad' : 'rotation-good'}>
                    {consecutive
                      ? `Có ${consecutive} lần trực hai ngày liên tiếp.`
                      : 'Trong 2 tuần sau ngày áp dụng, không ai bị trực hai ngày liền.'}
                  </li>
                </ul>
                {!!ready.suggestions.length && (
                  <div className="rotation-suggestions">
                    <span>Ngày gần đó không bị trực liền:</span>
                    {ready.suggestions.map((s) => (
                      <button type="button" key={s.date} onClick={() => pickDate(s.date)}>
                        {displayDate(s.date)} · {s.risks} cảnh báo cuối tuần
                      </button>
                    ))}
                  </div>
                )}
                {!!ready.preview.warnings.length && (
                  <details open={!!consecutive}>
                    <summary>
                      {consecutive
                        ? `Xem ${ready.preview.warnings.length} cảnh báo`
                        : `${otherWarnings} nhắc nhở (nghỉ ít, trùng cuối tuần)`}
                    </summary>
                    <ul className="rotation-warning-list">
                      {[...ready.preview.warnings]
                        .sort(
                          (a, b) =>
                            Number(b.kind === 'consecutive') - Number(a.kind === 'consecutive'),
                        )
                        .map((w, i) => (
                          <li
                            key={i}
                            className={w.kind === 'consecutive' ? 'rotation-critical' : ''}
                          >
                            <strong>{warningLabel[w.kind]}</strong> · {displayDate(w.previousDate)}{' '}
                            → {displayDate(w.date)} · {w.doctors.join(', ')}
                          </li>
                        ))}
                    </ul>
                  </details>
                )}
                {!!ready.preview.pinnedDates.length && (
                  <label className="rotation-check">
                    <input
                      type="checkbox"
                      checked={pinConfirmed}
                      onChange={(e) => setPinConfirmed(e.target.checked)}
                    />
                    Giữ nguyên {ready.preview.pinnedDates.length} ngày đã phân công riêng; các ngày
                    này không theo tua mới.
                  </label>
                )}
                {!!consecutive && (
                  <fieldset className="rotation-exception">
                    <legend>Ngoại lệ bất khả kháng</legend>
                    <label className="rotation-check">
                      <input
                        type="checkbox"
                        checked={exception}
                        onChange={(e) => {
                          setException(e.target.checked);
                          setConfirmed(false);
                        }}
                      />
                      Cho phép áp dụng dù có trực hai ngày liên tiếp
                    </label>
                    {exception && (
                      <>
                        <label>
                          Lý do ngoại lệ
                          <textarea
                            value={reason}
                            onChange={(e) => {
                              setReason(e.target.value);
                              setConfirmed(false);
                            }}
                            maxLength={1000}
                            rows={3}
                          />
                        </label>
                        <label className="rotation-check">
                          <input
                            type="checkbox"
                            checked={confirmed}
                            onChange={(e) => setConfirmed(e.target.checked)}
                          />
                          Tôi đã xem các ngày và bác sĩ nêu trên, xác nhận áp dụng ngoại lệ.
                        </label>
                      </>
                    )}
                  </fieldset>
                )}
                {effectiveDate > earliest && (
                  <p className="rotation-note">
                    Sau khi lưu, các thay đổi tiếp theo chỉ áp dụng được từ{' '}
                    {displayDate(effectiveDate)} trở đi.
                  </p>
                )}
                <button
                  type="button"
                  className="rotation-primary"
                  disabled={
                    !canWrite ||
                    busy ||
                    (!!consecutive && (!exception || !reason.trim() || !confirmed)) ||
                    (!!ready.preview.pinnedDates.length && !pinConfirmed)
                  }
                  onClick={() => void apply()}
                >
                  {busy ? 'Đang lưu…' : `Áp dụng từ ${displayDate(effectiveDate)}`}
                </button>
              </div>
            )}
            {dirty && kind === 'members' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  touch();
                  setDraft(null);
                }}
              >
                Bỏ thay đổi
              </button>
            )}
          </aside>

          {ready && !swapWaiting && (
            <details className="settings-compare">
              <summary>Xem lịch 14 ngày trước và sau ngày áp dụng</summary>
              {ready.preview.gaps.map((g) => (
                <p key={g.tourId} className="rotation-note">
                  <strong>{tourLabel(current, g.tourId)}</strong>:{' '}
                  {g.previousDate ? displayDate(g.previousDate) : 'chưa có lượt trước'} →{' '}
                  {g.nextDate ? displayDate(g.nextDate) : 'chưa có lượt sau'} ·{' '}
                  {g.restDays !== undefined ? `${g.restDays} ngày nghỉ` : 'chưa đủ dữ liệu'}
                </p>
              ))}
              <div className="rotation-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Ngày</th>
                      <th>Trước thay đổi</th>
                      <th>Sau thay đổi</th>
                      <th>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ready.preview.rows.map((r) => (
                      <tr
                        key={r.date}
                        className={r.date === effectiveDate ? 'rotation-changed' : ''}
                      >
                        <td>
                          {parseDate(r.date).toLocaleDateString('vi-VN', {
                            weekday: 'short',
                            day: '2-digit',
                            month: '2-digit',
                          })}
                        </td>
                        <td>
                          {r.before.tourName}
                          <small>{r.before.doctors.join(', ')}</small>
                        </td>
                        <td>
                          {r.after.tourName}
                          <small>{r.after.doctors.join(', ')}</small>
                        </td>
                        <td>
                          {r.after.pinned
                            ? 'Giữ phân công riêng'
                            : r.date < effectiveDate
                              ? 'Giữ lịch cũ'
                              : r.before.tourName === r.after.tourName
                                ? 'Giữ lượt'
                                : 'Đổi lượt'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
