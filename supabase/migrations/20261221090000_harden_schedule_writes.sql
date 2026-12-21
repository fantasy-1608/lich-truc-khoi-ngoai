-- Harden schedule writes without changing the email-unlock flow.
-- The app still unlocks editing by typing the editor email (by design).

-- 1) is_schedule_editor: same email comparison, but never returns NULL.
--    Before: if the editor_settings row were missing it returned NULL, and functions
--    using `if not is_schedule_editor(...)` (without coalesce) would let anyone through.
create or replace function public.is_schedule_editor(input_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select lower(trim(coalesce(input_email, ''))) = lower(trim(value))
    from public.editor_settings
    where key = 'editor_email'
  ), false);
$$;

-- 2) Legacy writers without the frozen-month / versioning guards. The app no longer calls them.
drop function if exists public.save_schedule_base_by_email(text, jsonb);
drop function if exists public.save_schedule_month_by_email(text, text, jsonb);

-- 3) Writes go through the guarded RPCs only; no direct table writes for signed-in users.
--    (The local-draft tool writes frozen months with the service_role key, which bypasses RLS.)
drop policy if exists authenticated_insert_schedule_base on public.schedule_base;
drop policy if exists authenticated_update_schedule_base on public.schedule_base;
drop policy if exists authenticated_insert_schedule_months on public.schedule_months;
drop policy if exists authenticated_update_schedule_months on public.schedule_months;
revoke insert, update, delete, truncate on public.schedule_base, public.schedule_months from anon, authenticated;
revoke truncate on public.editor_settings, public.shift_requests from anon, authenticated;

-- 4) Event-trigger helper is not an API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 5) Pin search_path on the two trigger functions flagged by the linter.
alter function public.set_updated_at() set search_path = public;
alter function public.clean_stale_camsync_records() set search_path = public;

-- Unchanged on purpose: the email-unlock RPCs stay callable by anon,
-- anon SELECT on schedule_base / schedule_months, submit_shift_request, get_shift_request_counts.
