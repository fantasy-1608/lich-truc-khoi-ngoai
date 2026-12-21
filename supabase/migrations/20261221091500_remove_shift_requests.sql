-- Remove the unused shift request (đăng ký nghỉ/đổi trực) feature.
drop function if exists public.submit_shift_request(date, text, text, date, text, text, text);
drop function if exists public.get_shift_request_counts();
drop function if exists public.list_shift_requests_by_email(text);
drop function if exists public.review_shift_request_by_email(text, uuid, text, text);
drop table if exists public.shift_requests;
