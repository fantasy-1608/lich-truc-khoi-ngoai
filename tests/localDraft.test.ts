import { describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  changesFor,
  clone,
  upcomingMonth,
  type MonthData,
  type RemoteRecord,
} from '../local-draft/model';
import { DraftService, type Remote, type Snapshot } from '../local-draft/server/service';
import { DiskStore, type Store } from '../local-draft/server/store';
import { checkRequest } from '../local-draft/server/plugin';
import type { IncomingMessage } from 'node:http';

class MemoryStore implements Store {
  values = new Map<string, unknown>();
  async read<T>(key: string) {
    return clone((this.values.get(key) as T) ?? null);
  }
  async write(key: string, value: unknown) {
    this.values.set(key, clone(value));
  }
}
const month = '2025-12',
  date = month + '-01',
  otherDate = month + '-02';
function fixture() {
  const store = new MemoryStore();
  let record: RemoteRecord = {
    updatedAt: '2026-01-01T00:00:00.000001+00:00',
    data: {
      departmentAssignments: { [date]: { ungTruc: ['Original'], pkdk: ['Clinic'] } },
      doctorOverrides: { [date]: ['On-call'] },
      scheduleSnapshots: { [date]: { doctors: ['Pinned'] } },
      holidaySchedule: { arbitrary: 'must-survive' },
      unknownFutureField: { keep: [1, 2, 3] },
    },
  };
  const remote: Remote = {
    project: 'https://example.supabase.co',
    loadMonth: vi.fn(async () => clone(record)),
    loadBase: vi.fn(async () => ({ doctors: [], tours: [], tourOrder: [] })),
    blockedReason: vi.fn(() => undefined),
    verifyEditor: vi.fn(async () => {}),
    saveMonth: vi.fn(async (_month: string, data: MonthData, expected: RemoteRecord) => {
      if (record.updatedAt !== expected.updatedAt) throw new Error('schedule_conflict');
      record = { data: clone(data), updatedAt: '2026-01-02T00:00:00.000002+00:00' };
    }),
  };
  const service = new DraftService(store, remote);
  return {
    store,
    remote,
    service,
    getRecord: () => clone(record),
    setRecord: (value: RemoteRecord) => {
      record = clone(value);
    },
  };
}
async function edited(f = fixture()) {
  const opened = await f.service.open(month);
  const draft = await f.service.edit(month, opened.revision, date, 'ungTruc', ['Local']);
  return { ...f, draft };
}
const sync = async (f: Awaited<ReturnType<typeof edited>>, ids = [`${date}/ungTruc`]) => {
  const review = await f.service.review(month, f.draft.revision);
  return f.service.sync(month, f.draft.revision, review.id, ids, 'editor@example.test');
};

describe('local department draft boundary', () => {
  it('stores repeated edits and versions on the machine only, resumes offline after restart', async () => {
    const f = await edited();
    const draft = await f.service.edit(month, f.draft.revision, otherDate, 'pkdv', ['Another']);
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
    expect(f.remote.verifyEditor).not.toHaveBeenCalled();
    expect([...f.store.values.keys()].filter((k) => k.startsWith('revisions/'))).toHaveLength(3);
    vi.mocked(f.remote.loadMonth).mockRejectedValue(new Error('offline'));
    expect(await new DraftService(f.store, f.remote).open(month)).toEqual(draft);
  });
  it('never seeds a writable baseline from defaults/cache when the online load fails', async () => {
    const f = fixture();
    vi.mocked(f.remote.loadMonth).mockRejectedValue(new Error('offline'));
    await expect(f.service.open(month)).rejects.toThrow('offline');
    expect(f.store.values.size).toBe(0);
  });
  it('rejects wrong month, invalid date, unknown role, duplicates and stale tab revisions', async () => {
    const f = await edited();
    for (const [d, r, names] of [
      ['2025-11-01', 'ungTruc', ['A']],
      ['2025-12-32', 'ungTruc', ['A']],
      [date, 'tourOrder', ['A']],
      [date, 'ungTruc', ['A', 'A']],
      [date, 'ungTruc', ['']],
    ] as const)
      await expect(
        f.service.edit(month, f.draft.revision, d, r as 'ungTruc', [...names]),
      ).rejects.toThrow();
    await expect(f.service.edit(month, 1, date, 'ungTruc', [])).rejects.toThrow('tab khác');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('refuses a draft captured from another Supabase project', async () => {
    const f = await edited();
    f.remote.project = 'https://different.supabase.co';
    await expect(f.service.open(month)).rejects.toThrow('dự án khác');
  });
  it('serializes concurrent tabs, allowing only the first edit at a shared revision', async () => {
    const f = await edited();
    const results = await Promise.allSettled([
      f.service.run(() => f.service.edit(month, f.draft.revision, date, 'pkdk', ['First'])),
      f.service.run(() => f.service.edit(month, f.draft.revision, date, 'pkdk', ['Second'])),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
  });
});

describe('selective sync and three-way comparison', () => {
  it('merges only the selected role into latest online JSON, retains unselected drafts and a full snapshot', async () => {
    const f = await edited();
    f.draft = await f.service.edit(month, f.draft.revision, otherDate, 'pkdv', ['Unselected']);
    const online = f.getRecord();
    online.data!.departmentAssignments![date].pkdk = ['Remote clinic'];
    online.data!.unrelated = { changedBy: 'another-user' };
    online.updatedAt = '2026-01-01T12:00:00+00:00';
    f.setRecord(online);
    const result = await sync(f);
    expect(f.getRecord().data).toEqual({
      ...online.data,
      departmentAssignments: {
        ...online.data!.departmentAssignments,
        [date]: { ungTruc: ['Local'], pkdk: ['Remote clinic'] },
      },
    });
    expect(changesFor(result.draft).map((c) => c.id)).toEqual([`${otherDate}/pkdv`]);
    const snapshot = await f.store.read<Snapshot>(`snapshots/${result.snapshotId}.json`);
    expect(snapshot?.before).toEqual(online);
    expect(snapshot?.draft).toEqual(f.draft);
    expect(snapshot?.status).toBe('verified');
    expect(f.remote.saveMonth).toHaveBeenCalledTimes(1);
    expect(vi.mocked(f.remote.saveMonth).mock.calls[0][2].updatedAt).toBe(online.updatedAt);
  });
  it('does not allow selecting a conflicting cell and preserves the complete local draft', async () => {
    const f = await edited();
    const online = f.getRecord();
    online.data!.departmentAssignments![date].ungTruc = ['Other user'];
    f.setRecord(online);
    const review = await f.service.review(month, f.draft.revision);
    expect(review.changes[0].status).toBe('conflict');
    await expect(
      f.service.sync(month, f.draft.revision, review.id, [review.changes[0].id], 'editor'),
    ).rejects.toThrow('xung đột');
    expect(await f.service.open(month)).toEqual(f.draft);
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('retains unresolved conflicts after syncing a different cell; keep-online resolves only its chosen cell locally', async () => {
    const f = await edited();
    f.draft = await f.service.edit(month, f.draft.revision, date, 'pkdk', ['Local clinic']);
    const online = f.getRecord();
    online.data!.departmentAssignments![date].pkdk = ['Conflicting clinic'];
    f.setRecord(online);
    const result = await sync(f);
    const review = await f.service.review(month, result.draft.revision);
    expect(review.changes).toHaveLength(1);
    expect(review.changes[0].status).toBe('conflict');
    const next = await f.service.keepOnline(
      month,
      result.draft.revision,
      review.id,
      `${date}/pkdk`,
    );
    expect(changesFor(next)).toHaveLength(0);
    expect(f.remote.saveMonth).toHaveBeenCalledTimes(1);
  });
  it('rechecks online after preview, aborts a stale review and never force-writes', async () => {
    const f = await edited();
    const review = await f.service.review(month, f.draft.revision);
    const online = f.getRecord();
    online.updatedAt = 'new';
    f.setRecord(online);
    await expect(
      f.service.sync(month, f.draft.revision, review.id, [review.changes[0].id], 'editor'),
    ).rejects.toThrow('sau khi so sánh');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('handles changes between final read and atomic CAS without overwriting another user', async () => {
    const f = await edited();
    vi.mocked(f.remote.saveMonth).mockImplementation(async () => {
      const online = f.getRecord();
      online.data!.departmentAssignments![date].ungTruc = ['Concurrent'];
      online.updatedAt = 'changed-during-request';
      f.setRecord(online);
      throw new Error('schedule_conflict');
    });
    await expect(sync(f)).rejects.toThrow('chưa xác định');
    expect(f.getRecord().data!.departmentAssignments![date].ungTruc).toEqual(['Concurrent']);
    const draft = await f.service.open(month);
    expect(draft.working.departmentAssignments![date].ungTruc).toEqual(['Local']);
    expect(draft.pendingSnapshot).toBeTruthy();
  });
  it('treats already-applied changes as local acknowledgement without another online write', async () => {
    const f = await edited();
    const online = f.getRecord();
    online.data!.departmentAssignments![date].ungTruc = ['Local'];
    f.setRecord(online);
    const result = await sync(f);
    expect(changesFor(result.draft)).toHaveLength(0);
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('preserves deliberate clearing of a role as an empty list', async () => {
    const f = await edited();
    f.draft = await f.service.edit(month, f.draft.revision, date, 'ungTruc', []);
    await sync(f);
    expect(f.getRecord().data!.departmentAssignments![date].ungTruc).toEqual([]);
    expect(f.getRecord().data!.departmentAssignments![date].pkdk).toEqual(['Clinic']);
  });
});

describe('fail-closed backup, permissions and uncertain outcomes', () => {
  it('blocks frozen month sync without admin access but still permits local edits and comparison', async () => {
    const f = await edited();
    vi.mocked(f.remote.blockedReason).mockReturnValue('Thiếu quyền quản trị');
    const review = await f.service.review(month, f.draft.revision);
    expect(review.canSync).toBe(false);
    await expect(
      f.service.sync(month, f.draft.revision, review.id, [review.changes[0].id], 'editor'),
    ).rejects.toThrow('Thiếu quyền');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('requires verified editor email and a durable snapshot before any remote mutation', async () => {
    const f = await edited();
    vi.mocked(f.remote.verifyEditor).mockRejectedValueOnce(new Error('not_authorized'));
    await expect(sync(f)).rejects.toThrow('not_authorized');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
    const write = f.store.write.bind(f.store);
    vi.spyOn(f.store, 'write').mockImplementation(async (key, value) => {
      if (key.startsWith('snapshots/')) throw new Error('disk full');
      return write(key, value);
    });
    await expect(sync(f)).rejects.toThrow('disk full');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('never sends when persisting the pending journal pointer fails', async () => {
    const f = await edited();
    const write = f.store.write.bind(f.store);
    vi.spyOn(f.store, 'write').mockImplementation(async (key, value) => {
      if (key.startsWith('drafts/')) throw new Error('disk unavailable');
      return write(key, value);
    });
    await expect(sync(f)).rejects.toThrow('disk unavailable');
    expect(f.remote.saveMonth).not.toHaveBeenCalled();
  });
  it('reads back a commit whose response was lost and does not send it twice', async () => {
    const f = await edited();
    const save = f.remote.saveMonth;
    vi.mocked(f.remote.saveMonth).mockImplementationOnce(async (...args) => {
      const data = args[1];
      f.setRecord({ data, updatedAt: 'committed' });
      throw new Error('response lost');
    });
    const result = await sync(f);
    expect(result.draft.pendingSnapshot).toBeUndefined();
    expect(changesFor(result.draft)).toHaveLength(0);
    expect(save).toHaveBeenCalledTimes(1);
    await expect(
      f.service.sync(month, f.draft.revision, 'old-review', [`${date}/ungTruc`], 'editor'),
    ).rejects.toThrow();
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('retains pending state on readback failure and recovers after restarting without a second write', async () => {
    const f = await edited();
    vi.mocked(f.remote.saveMonth).mockImplementationOnce(async (_m, data) => {
      f.setRecord({ data, updatedAt: 'committed' });
      vi.mocked(f.remote.loadMonth).mockRejectedValueOnce(new Error('readback offline'));
    });
    await expect(sync(f)).rejects.toThrow('Chưa đọc lại');
    const draft = await f.service.open(month);
    expect(draft.pendingSnapshot).toBeTruthy();
    await expect(f.service.edit(month, draft.revision, date, 'pkdk', [])).rejects.toThrow(
      'chưa rõ',
    );
    const recovered = await new DraftService(f.store, f.remote).recover(month);
    expect(recovered.pendingSnapshot).toBeUndefined();
    expect(changesFor(recovered)).toHaveLength(0);
    expect(f.remote.saveMonth).toHaveBeenCalledTimes(1);
  });
  it('keeps a rejected write as an editable draft with a not-applied snapshot', async () => {
    const f = await edited();
    vi.mocked(f.remote.saveMonth).mockRejectedValue(new Error('denied'));
    await expect(sync(f)).rejects.toThrow('chưa nhận');
    const draft = await f.service.open(month);
    expect(draft.pendingSnapshot).toBeUndefined();
    expect(changesFor(draft)).toHaveLength(1);
    const snapshots = [...f.store.values.entries()].filter(([k]) => k.startsWith('snapshots/'));
    expect((snapshots[0][1] as Snapshot).status).toBe('not-applied');
    expect(f.remote.saveMonth).toHaveBeenCalledTimes(1);
  });
});

describe('local perimeter and disk', () => {
  it('uses Vietnam month boundary, including UTC and year rollover', () => {
    expect(upcomingMonth(new Date('2026-10-31T16:59:59Z'))).toBe('2026-11');
    expect(upcomingMonth(new Date('2026-10-31T17:00:00Z'))).toBe('2026-12');
    expect(upcomingMonth(new Date('2026-12-20T00:00:00Z'))).toBe('2027-01');
  });
  it('rejects LAN, remote origins, DNS rebinding and missing custom request header', () => {
    const req = {
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:4317', 'x-local-draft': '1', origin: 'http://127.0.0.1:4317' },
    };
    expect(() => checkRequest(req as unknown as IncomingMessage, 4317)).not.toThrow();
    for (const bad of [
      { ...req, socket: { remoteAddress: '192.168.1.2' } },
      { ...req, headers: { ...req.headers, origin: 'https://evil.example' } },
      { ...req, headers: { ...req.headers, host: 'evil.example:4317' } },
      { ...req, headers: { ...req.headers, 'x-local-draft': undefined } },
      { ...req, headers: { ...req.headers, 'sec-fetch-site': 'cross-site' } },
    ])
      expect(() => checkRequest(bad as unknown as IncomingMessage, 4317)).toThrow();
  });
  it('writes private atomic files, refuses path traversal and never replaces corrupt JSON with defaults', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'local-roster-draft-'));
    try {
      const store = new DiskStore(directory);
      await store.write(`drafts/${month}.json`, { original: true });
      expect(await store.read(`drafts/${month}.json`)).toEqual({ original: true });
      expect((await fs.stat(path.join(directory, `drafts/${month}.json`))).mode & 0o777).toBe(
        0o600,
      );
      await expect(store.write('../outside.json', {})).rejects.toThrow('Invalid local path');
      await fs.writeFile(path.join(directory, `drafts/${month}.json`), 'corrupted');
      await expect(store.read(`drafts/${month}.json`)).rejects.toThrow('Không đọc được nháp');
      expect(await fs.readFile(path.join(directory, `drafts/${month}.json`), 'utf8')).toBe(
        'corrupted',
      );
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
});
