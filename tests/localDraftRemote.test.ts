import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createRemote } from '../local-draft/server/remote';
import { upcomingMonth } from '../local-draft/model';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));
function clientMock() {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { updated_at: 'new' }, error: null }),
    single: vi.fn().mockResolvedValue({ data: { updated_at: 'new' }, error: null }),
  };
  return {
    from: vi.fn(() => chain),
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    chain,
  };
}
const env = {
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
};
const expected = { updatedAt: '2026-01-01T01:02:03.123456+00:00', data: { keep: true } };
const data = { keep: true, departmentAssignments: { '2025-12-01': { ungTruc: ['Local'] } } };

describe('Supabase adapter perimeter', () => {
  beforeEach(() => vi.mocked(createClient).mockReset());
  it('blocks old-month mutation when only the normal public key is configured', async () => {
    const publicClient = clientMock();
    vi.mocked(createClient).mockReturnValue(
      publicClient as unknown as ReturnType<typeof createClient>,
    );
    const remote = createRemote(env);
    expect(remote.blockedReason('2025-12')).toContain('LOCAL_DRAFT_ADMIN_KEY');
    await expect(remote.saveMonth('2025-12', data, expected, 'editor')).rejects.toThrow(
      'Thiếu quyền',
    );
    expect(publicClient.rpc).not.toHaveBeenCalled();
    expect(publicClient.from).not.toHaveBeenCalled();
  });
  it('uses the verified existing RPC with its exact timestamp for an unlocked month', async () => {
    const client = clientMock();
    vi.mocked(createClient).mockReturnValue(client as unknown as ReturnType<typeof createClient>);
    const remote = createRemote(env),
      month = upcomingMonth();
    await remote.saveMonth(month, data, expected, 'editor@example.test');
    expect(client.rpc).toHaveBeenCalledWith('save_schedule_month_if_current_by_email', {
      input_email: 'editor@example.test',
      input_month: month,
      input_data: data,
      expected_updated_at: expected.updatedAt,
    });
    expect(client.from).not.toHaveBeenCalled();
  });
  it('keeps the admin client server-only and restricts source restore by month AND exact timestamp', async () => {
    const publicClient = clientMock(),
      adminClient = clientMock();
    vi.mocked(createClient)
      .mockReturnValueOnce(publicClient as unknown as ReturnType<typeof createClient>)
      .mockReturnValueOnce(adminClient as unknown as ReturnType<typeof createClient>);
    const remote = createRemote({ ...env, LOCAL_DRAFT_ADMIN_KEY: 'sb_secret_test-local-only' });
    await remote.verifyEditor('editor@example.test');
    await remote.saveMonth('2025-12', data, expected, 'editor@example.test');
    expect(publicClient.rpc).toHaveBeenCalledWith('is_schedule_editor', {
      input_email: 'editor@example.test',
    });
    expect(adminClient.from).toHaveBeenCalledExactlyOnceWith('schedule_months');
    expect(adminClient.chain.update).toHaveBeenCalledExactlyOnceWith({ data });
    expect(adminClient.chain.eq.mock.calls).toEqual([
      ['month', '2025-12'],
      ['updated_at', expected.updatedAt],
    ]);
    expect(adminClient.rpc).not.toHaveBeenCalled();
    expect(publicClient.from).not.toHaveBeenCalled();
    const options = vi.mocked(createClient).mock.calls[1][2];
    expect(options?.auth?.persistSession).toBe(false);
    expect(options?.db).toMatchObject({ retry: false });
  });
  it('treats zero updated rows as a conflict and never retries or upserts', async () => {
    const client = clientMock();
    client.chain.maybeSingle.mockResolvedValue({ data: null, error: null } as never);
    vi.mocked(createClient).mockReturnValue(client as unknown as ReturnType<typeof createClient>);
    const remote = createRemote({ ...env, LOCAL_DRAFT_ADMIN_KEY: 'sb_secret_test-local-only' });
    await expect(remote.saveMonth('2025-12', data, expected, 'editor')).rejects.toThrow(
      'phiên bản',
    );
    expect(client.chain.update).toHaveBeenCalledTimes(1);
    expect(client.chain.insert).not.toHaveBeenCalled();
  });
  it('rejects a public key in the admin slot and fails verification without an authorized editor', async () => {
    expect(() => createRemote({ ...env, LOCAL_DRAFT_ADMIN_KEY: 'sb_publishable_wrong' })).toThrow(
      'secret/service_role',
    );
    const client = clientMock();
    client.rpc.mockResolvedValue({ data: false, error: null });
    vi.mocked(createClient).mockReturnValue(client as unknown as ReturnType<typeof createClient>);
    await expect(createRemote(env).verifyEditor('stranger@example.test')).rejects.toThrow(
      'chưa được xác nhận',
    );
  });
});
