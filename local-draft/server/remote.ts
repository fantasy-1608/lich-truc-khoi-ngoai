import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { upcomingMonth, type MonthData, type RemoteRecord } from '../model';
import { DraftError, type Remote } from './service';

const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  db: { schema: 'public' as const, retry: false },
  global: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(15_000) }),
  },
};
export function createRemote(env: Record<string, string>): Remote {
  const url = env.VITE_SUPABASE_URL,
    key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Thiếu cấu hình Supabase hiện có trong .env.local.');
  const project = new URL(url).origin;
  // Server-only, explicitly supplied credential. Never re-use a VITE_* secret.
  const adminKey = env.LOCAL_DRAFT_ADMIN_KEY;
  if (adminKey && !isAdminKey(adminKey))
    throw new Error('LOCAL_DRAFT_ADMIN_KEY phải là secret/service_role key, chỉ lưu ở máy.');
  const client = createClient(project, key, options);
  const admin: SupabaseClient | null = adminKey ? createClient(project, adminKey, options) : null;
  return {
    project,
    async loadMonth(month) {
      const { data, error } = await client
        .from('schedule_months')
        .select('data, updated_at')
        .eq('month', month)
        .maybeSingle();
      if (error)
        throw new DraftError('Không đọc được tháng từ Supabase. Nháp local được giữ nguyên.', 503);
      if (
        data &&
        (!data.updated_at ||
          !data.data ||
          typeof data.data !== 'object' ||
          Array.isArray(data.data))
      )
        throw new DraftError(
          'Dữ liệu tháng online sai định dạng. Không tạo hoặc ghi đè nháp.',
          409,
        );
      return { data: (data?.data as MonthData) ?? null, updatedAt: data?.updated_at ?? null };
    },
    async loadBase() {
      const { data, error } = await client
        .from('schedule_base')
        .select('data')
        .eq('id', 'default')
        .single();
      if (error || !data?.data)
        throw new DraftError(
          'Không đọc được cấu hình lịch. Không dùng dữ liệu mặc định để tạo nháp.',
          503,
        );
      return data.data as Record<string, unknown>;
    },
    blockedReason(month) {
      return month < upcomingMonth() && !admin
        ? 'Supabase khóa tháng này. Cần LOCAL_DRAFT_ADMIN_KEY trong .env.local ở máy để đồng bộ ngoại lệ; nháp vẫn sửa và lưu bình thường.'
        : undefined;
    },
    async verifyEditor(email) {
      const { data, error } = await client.rpc('is_schedule_editor', { input_email: email });
      if (error || data !== true)
        throw new DraftError(
          'Email chưa được xác nhận là người quản lý lịch. Chưa ghi dữ liệu.',
          403,
        );
    },
    async saveMonth(month: string, data: MonthData, expected: RemoteRecord, email: string) {
      if (month >= upcomingMonth()) {
        const result = await client.rpc('save_schedule_month_if_current_by_email', {
          input_email: email,
          input_month: month,
          input_data: data,
          expected_updated_at: expected.updatedAt,
        });
        if (result.error) throw new DraftError('Supabase từ chối lưu hoặc phiên bản đã đổi.', 409);
        return;
      }
      if (!admin) throw new DraftError('Thiếu quyền quản trị cho tháng bị khóa.', 403);
      // Authorized source restoration on this machine. No schema/RPC changes.
      // The timestamp predicate is checked atomically by Postgres, not just in UI.
      const result = expected.updatedAt
        ? await admin
            .from('schedule_months')
            .update({ data })
            .eq('month', month)
            .eq('updated_at', expected.updatedAt)
            .select('updated_at')
            .maybeSingle()
        : await admin.from('schedule_months').insert({ month, data }).select('updated_at').single();
      if (result.error || !result.data)
        throw new DraftError('Supabase từ chối lưu hoặc phiên bản đã đổi.', 409);
    },
  };
}
function isAdminKey(key: string) {
  if (key.startsWith('sb_secret_')) return true;
  try {
    return (
      JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'service_role'
    );
  } catch {
    return false;
  }
}
