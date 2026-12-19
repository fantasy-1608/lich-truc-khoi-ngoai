import { randomUUID } from 'node:crypto';
import type { DepartmentRole } from '../../types';
import {
  assertCell,
  assertMonth,
  cell,
  changesFor,
  clone,
  equal,
  mergedSelection,
  rebaseDraft,
  setCell,
} from '../model';
import type { Change, Draft, MonthData, RemoteRecord, Review } from '../model';
import type { Store } from './store';

export class DraftError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export interface Remote {
  project: string;
  loadMonth(month: string): Promise<RemoteRecord>;
  loadBase(): Promise<Record<string, unknown>>;
  blockedReason(month: string): string | undefined;
  verifyEditor(email: string): Promise<void>;
  saveMonth(month: string, data: MonthData, expected: RemoteRecord, email: string): Promise<void>;
}
export interface Snapshot {
  version: 1;
  id: string;
  createdAt: string;
  project: string;
  month: string;
  draft: Draft;
  before: RemoteRecord;
  intended: MonthData;
  selected: Change[];
  status: 'prepared' | 'verified' | 'not-applied' | 'uncertain';
  observed?: RemoteRecord;
}
export class DraftService {
  private reviews = new Map<string, Review>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    readonly store: Store,
    readonly remote: Remote,
  ) {}
  // Serializes tabs and prevents double-clicks from using the same revision.
  run<T>(action: () => Promise<T>): Promise<T> {
    const task = this.queue.then(action);
    this.queue = task.catch(() => {});
    return task;
  }
  private key(month: string) {
    assertMonth(month);
    return `drafts/${month}.json`;
  }
  private async read(month: string) {
    const draft = await this.store.read<Draft>(this.key(month));
    if (!draft) throw new DraftError('Chưa mở tháng này từ Supabase.', 404);
    if (draft.version !== 1 || draft.project !== this.remote.project || draft.month !== month)
      throw new DraftError('Nháp thuộc dự án khác hoặc sai định dạng. Không ghi đè.', 409);
    return draft;
  }
  private check(draft: Draft, revision: number) {
    if (draft.revision !== revision)
      throw new DraftError('Nháp đã đổi ở tab khác. Tải lại nháp trước khi tiếp tục.', 409);
    if (draft.pendingSnapshot)
      throw new DraftError(
        'Lần đồng bộ trước chưa rõ kết quả. Bấm Kiểm tra lần đồng bộ trước.',
        409,
      );
  }
  private async persist(draft: Draft): Promise<Draft> {
    const next = clone(draft);
    next.revision++;
    next.savedAt = new Date().toISOString();
    await this.store.write(`revisions/${next.month}-${next.revision}-${randomUUID()}.json`, next);
    await this.store.write(this.key(next.month), next);
    this.reviews.forEach((v, k) => {
      if (v.month === next.month) this.reviews.delete(k);
    });
    return next;
  }
  async open(month: string): Promise<Draft> {
    const existing = await this.store.read<Draft>(this.key(month));
    if (existing) return this.read(month); // works offline; never refresh over a draft
    const [record, base] = await Promise.all([
      this.remote.loadMonth(month),
      this.remote.loadBase(),
    ]);
    const draft: Draft = {
      version: 1,
      project: this.remote.project,
      month,
      revision: 0,
      savedAt: '',
      baseline: clone(record),
      working: clone(record.data ?? {}),
      base,
    };
    return this.persist(draft);
  }
  async edit(
    month: string,
    revision: number,
    date: string,
    role: DepartmentRole,
    names: string[],
  ): Promise<Draft> {
    assertCell(month, date, role, names);
    const draft = await this.read(month);
    this.check(draft, revision);
    setCell(draft.working, date, role, names);
    return this.persist(draft);
  }
  async keepOnline(month: string, revision: number, reviewId: string, id: string): Promise<Draft> {
    const draft = await this.read(month);
    this.check(draft, revision);
    const review = this.reviews.get(reviewId);
    if (!review || review.month !== month || review.revision !== revision)
      throw new DraftError('So sánh đã cũ. Hãy so sánh lại.', 409);
    if (!review.changes.some((c) => c.id === id)) throw new DraftError('Không tìm thấy thay đổi.');
    // Explicit conflict resolution, persisted locally, no remote mutation.
    return this.persist(rebaseDraft(draft, review.remote, [id]));
  }
  async review(month: string, revision: number): Promise<Review> {
    const draft = await this.read(month);
    this.check(draft, revision);
    const remote = await this.remote.loadMonth(month);
    const blockedReason = this.remote.blockedReason(month);
    const review: Review = {
      id: randomUUID(),
      month,
      revision,
      remote,
      changes: changesFor(draft, remote),
      createdAt: new Date().toISOString(),
      canSync: !blockedReason,
      blockedReason,
    };
    // Bound memory and expire older previews rather than ever reusing them.
    this.reviews.forEach((v, k) => {
      if (v.month === month) this.reviews.delete(k);
    });
    if (this.reviews.size > 100) this.reviews.clear();
    this.reviews.set(review.id, clone(review));
    return review;
  }
  private async finish(snapshot: Snapshot, draft: Draft, observed: RemoteRecord): Promise<Draft> {
    const next = await this.persist(
      rebaseDraft(
        draft,
        observed,
        snapshot.selected.map((c) => c.id),
      ),
    );
    // Draft first: if journaling fails afterwards, another click still cannot replay old changes.
    await this.store.write(`snapshots/${snapshot.id}.json`, {
      ...snapshot,
      status: 'verified',
      observed,
    });
    return next;
  }
  async recover(month: string): Promise<Draft> {
    const draft = await this.read(month);
    if (!draft.pendingSnapshot) return draft;
    const snapshot = await this.store.read<Snapshot>(`snapshots/${draft.pendingSnapshot}.json`);
    if (!snapshot || snapshot.project !== draft.project || snapshot.month !== month)
      throw new DraftError('Không đọc được snapshot. Giữ nguyên nháp để kiểm tra.', 409);
    const observed = await this.remote.loadMonth(month);
    if (snapshot.selected.every((c) => equal(cell(observed.data, c.date, c.role), c.after)))
      return this.finish(snapshot, draft, observed);
    // Only an unchanged row proves no write. Any ambiguous result stays blocked.
    if (equal(observed, snapshot.before)) {
      await this.store.write(`snapshots/${snapshot.id}.json`, {
        ...snapshot,
        status: 'not-applied',
        observed,
      });
      delete draft.pendingSnapshot;
      return this.persist(draft);
    }
    await this.store.write(`snapshots/${snapshot.id}.json`, {
      ...snapshot,
      status: 'uncertain',
      observed,
    });
    throw new DraftError(
      'Kết quả đồng bộ chưa xác định vì online đã đổi. Nháp và snapshot còn nguyên; cần đối chiếu trước khi ghi tiếp.',
      409,
    );
  }
  async sync(
    month: string,
    revision: number,
    reviewId: string,
    selectedIds: string[],
    email: string,
  ): Promise<{ draft: Draft; snapshotId?: string }> {
    const draft = await this.read(month);
    this.check(draft, revision);
    const review = this.reviews.get(reviewId);
    if (
      !review ||
      review.month !== month ||
      review.revision !== revision ||
      Date.now() - Date.parse(review.createdAt) > 15 * 60_000
    )
      throw new DraftError('So sánh đã cũ. Hãy so sánh lại trước khi đồng bộ.', 409);
    if (
      !Array.isArray(selectedIds) ||
      !selectedIds.length ||
      new Set(selectedIds).size !== selectedIds.length
    )
      throw new DraftError('Hãy chọn ít nhất một thay đổi.');
    const selected = selectedIds.map((id) => review.changes.find((c) => c.id === id));
    if (selected.some((c) => !c)) throw new DraftError('Lựa chọn không thuộc bản so sánh.');
    const changes = selected as Change[];
    if (changes.some((c) => c.status === 'conflict'))
      throw new DraftError('Có xung đột ở ô đã chọn. Không đồng bộ.', 409);
    const current = await this.remote.loadMonth(month);
    if (!equal(current, review.remote))
      throw new DraftError('Online đã đổi sau khi so sánh. Hãy so sánh lại; chưa ghi gì.', 409);
    if (changes.every((c) => c.status === 'already-applied'))
      return { draft: await this.persist(rebaseDraft(draft, current, selectedIds)) };
    const reason = this.remote.blockedReason(month);
    if (reason) throw new DraftError(reason, 403);
    if (typeof email !== 'string' || !email.trim() || email.length > 254)
      throw new DraftError('Nhập email người quản lý lịch.');
    await this.remote.verifyEditor(email.trim());
    const intended = mergedSelection(current, changes);
    const snapshot: Snapshot = {
      version: 1,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      project: draft.project,
      month,
      draft: clone(draft),
      before: current,
      intended,
      selected: changes,
      status: 'prepared',
    };
    // Both durable records must succeed BEFORE the single remote mutation.
    await this.store.write(`snapshots/${snapshot.id}.json`, snapshot);
    draft.pendingSnapshot = snapshot.id;
    await this.persist(draft);
    this.reviews.delete(reviewId);
    try {
      await this.remote.saveMonth(month, intended, current, email.trim());
    } catch {
      // No retry: the response may have been lost after the commit.
    }
    try {
      const recovered = await this.recover(month);
      const journal = await this.store.read<Snapshot>(`snapshots/${snapshot.id}.json`);
      if (journal?.status !== 'verified')
        throw new DraftError(
          'Supabase chưa nhận thay đổi (quyền ghi hoặc conflict). Nháp còn nguyên. Hãy so sánh lại.',
          409,
        );
      return { draft: recovered, snapshotId: snapshot.id };
    } catch (error) {
      if (error instanceof DraftError) throw error;
      throw new DraftError(
        'Chưa đọc lại được kết quả từ Supabase. Nháp và snapshot đã giữ lại. Bấm Kiểm tra lần đồng bộ trước.',
        503,
      );
    }
  }
}
