import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LocalDraftApp from '../local-draft/LocalDraftApp';
import { changesFor, vietnamMonth, type Draft } from '../local-draft/model';

vi.mock('../components/department/DepartmentDayCell', () => ({
  default: () => <div>Calendar cell</div>,
}));
vi.mock('../components/department/AssignmentPopover', () => ({ default: () => null }));
afterEach(cleanup);

function setup(blocked = false) {
  const month = vietnamMonth(),
    date = `${month}-01`;
  const draft: Draft = {
    version: 1,
    month,
    project: 'https://example.supabase.co',
    revision: 2,
    savedAt: '2026-11-01T07:00:00Z',
    base: { doctors: [], tours: [], tourOrder: [] },
    baseline: { data: {}, updatedAt: 'original' },
    working: { departmentAssignments: { [date]: { ungTruc: ['Synthetic doctor'] } } },
  };
  const requests: { route: string; body?: Record<string, unknown> }[] = [];
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const route = String(url).split('/').at(-1)!;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ route, body });
    let result: unknown;
    if (route === 'session') result = { token: 'test-token', project: draft.project };
    else if (route === 'open') result = draft;
    else if (route === 'review')
      result = {
        id: 'review',
        month,
        revision: draft.revision,
        remote: draft.baseline,
        changes: changesFor(draft),
        createdAt: draft.savedAt,
        canSync: !blocked,
        blockedReason: blocked ? 'Cần LOCAL_DRAFT_ADMIN_KEY' : undefined,
      };
    else if (route === 'sync')
      result = { draft: { ...draft, working: {} }, snapshotId: 'snapshot-test' };
    return { ok: true, json: async () => result } as Response;
  });
  render(<LocalDraftApp />);
  return { requests, month, date };
}

describe('explicit local sync UI', () => {
  it('does no sync on mount or comparison; requires an explicit cell selection and manager email', async () => {
    const f = setup();
    await screen.findByText(/1 ô thay đổi/);
    expect(f.requests.map((r) => r.route)).toEqual(['session', 'open']);
    fireEvent.click(screen.getByRole('button', { name: 'So sánh với online' }));
    const checkbox = await screen.findByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    const sync = screen.getByRole('button', { name: /Đồng bộ lên Supabase/ });
    expect(sync).toBeDisabled();
    fireEvent.click(checkbox);
    expect(sync).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Email người quản lý lịch'), {
      target: { value: 'editor@example.test' },
    });
    expect(sync).toBeEnabled();
    expect(f.requests.some((r) => r.route === 'sync')).toBe(false);
    fireEvent.click(sync);
    await screen.findByText(/Đã xác nhận 1 ô/);
    expect(f.requests.filter((r) => r.route === 'sync')).toEqual([
      {
        route: 'sync',
        body: {
          month: f.month,
          revision: 2,
          reviewId: 'review',
          selectedIds: [`${f.date}/ungTruc`],
          email: 'editor@example.test',
          confirm: 'sync-selected-month',
        },
      },
    ]);
  });
  it('shows missing old-month access and keeps the sync button disabled', async () => {
    setup(true);
    await screen.findByText(/1 ô thay đổi/);
    fireEvent.click(screen.getByRole('button', { name: 'So sánh với online' }));
    await screen.findByText('Cần LOCAL_DRAFT_ADMIN_KEY');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Email người quản lý lịch'), {
      target: { value: 'editor@example.test' },
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Đồng bộ lên Supabase/ })).toBeDisabled(),
    );
  });
});
