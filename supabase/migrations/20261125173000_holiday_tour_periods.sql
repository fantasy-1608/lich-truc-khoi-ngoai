-- Support versioned 5th-tour holiday periods (`rotationConfig.holidayPeriods`)
-- in both schedule calculation and CAS-protected RPC persistence.

create or replace function public.rotation_doctors_for_date(
  input_day date,
  input_config jsonb,
  input_months jsonb
) returns text[]
language plpgsql
immutable
security invoker
set search_path = public
as $$
declare
  base jsonb := input_config->'baseline';
  roster jsonb := base;
  versions jsonb := coalesce(input_config->'versions', '[]'::jsonb);
  holiday_periods jsonb := input_config->'holidayPeriods';
  key text := to_char(input_day, 'YYYY-MM-DD');
  month_data jsonb := coalesce(input_months->to_char(input_day, 'YYYY-MM'), '{}'::jsonb);
  item jsonb;
  tour jsonb;
  doctor jsonb;
  names text[] := '{}';
  old_order text[];
  new_order text[];
  extended text[];
  extended_slots integer[];
  anchor date;
  cur_anchor date;
  cur_base_slot integer;
  p_start date;
  p_end date;
  slot_at_start integer;
  prev_slot integer;
  duration integer;
  after_idx integer;
  val integer;
  resolved_holiday boolean := false;
  h jsonb;
  hs date;
  he date;
  hid text;
  phase integer;
  ix integer;
  next_ix integer;
  tour_id text;
  insertion integer;
begin
  for item in select value from jsonb_array_elements(versions) loop
    if (item->>'effectiveDate')::date <= input_day then
      roster := item->'roster';
    end if;
  end loop;

  item := coalesce(
    month_data->'doctorOverrides'->key,
    roster->'holidaySchedule'->'doctorOverrides'->key,
    month_data->'scheduleSnapshots'->key->'doctors'
  );
  if item is not null then
    select coalesce(array_agg(value), '{}') into names from jsonb_array_elements_text(item);
    return names;
  end if;

  select array_agg(value order by ordinal)
  into old_order
  from jsonb_array_elements_text(base->'tourOrder') with ordinality as a(value, ordinal);

  select array_agg(value order by ordinal)
  into new_order
  from jsonb_array_elements_text(roster->'tourOrder') with ordinality as a(value, ordinal);

  anchor := coalesce((base->>'rotationStartDate')::date, date '2025-11-01');
  if input_day < anchor then
    anchor := date '2025-11-01';
  end if;
  if input_day < anchor then
    return '{}';
  end if;

  if not (month_data->'tourOverrides' ? key)
     and jsonb_typeof(holiday_periods) = 'array'
     and jsonb_array_length(holiday_periods) > 0 then
    cur_anchor := anchor;
    cur_base_slot := 0;

    for item in
      select value
      from jsonb_array_elements(holiday_periods) as value
      order by (value->>'startDate')::date asc
    loop
      p_start := (item->>'startDate')::date;
      p_end := (item->>'endDate')::date;
      if input_day < p_start then
        exit;
      end if;
      if p_start < cur_anchor then
        continue;
      end if;

      slot_at_start := ((cur_base_slot + (p_start - cur_anchor)) % 4 + 4) % 4;
      prev_slot := ((slot_at_start - 1) % 4 + 4) % 4;
      insertion := greatest(0, least(coalesce((item->>'insertionIndex')::int, 4), 4));
      extended_slots := array[0, 1, 2, 3];
      extended_slots :=
        coalesce(extended_slots[1:insertion], '{}'::int[])
        || array[-1]
        || coalesce(extended_slots[insertion + 1:4], '{}'::int[]);

      ix := array_position(extended_slots, prev_slot) % 5;

      if input_day <= p_end then
        val := extended_slots[((ix + (input_day - p_start)) % 5 + 5) % 5 + 1];
        if val = -1 then
          select coalesce(array_agg(value), '{}')
          into names
          from jsonb_array_elements_text(item->'doctors');
          return names;
        else
          phase := val;
          resolved_holiday := true;
          exit;
        end if;
      end if;

      duration := (p_end - p_start) + 1;
      after_idx := ((ix + duration) % 5 + 5) % 5;
      if extended_slots[after_idx + 1] = -1 then
        after_idx := (after_idx + 1) % 5;
      end if;
      cur_base_slot := extended_slots[after_idx + 1];
      cur_anchor := p_end + 1;
    end loop;

    if not resolved_holiday then
      phase := ((cur_base_slot + (input_day - cur_anchor)) % 4 + 4) % 4;
    end if;
  else
    phase := (input_day - anchor) % cardinality(old_order);
    h := base->'holidaySchedule';
    hs := (h->>'startDate')::date;
    he := (h->>'endDate')::date;
    hid := h->>'holidayTourId';
    if hs is not null and he is not null and hid is not null and input_day >= hs then
      insertion := greatest(
        0,
        least(coalesce((h->>'holidayInsertionIndex')::int, cardinality(old_order)), cardinality(old_order))
      );
      extended :=
        coalesce(old_order[1:insertion], '{}')
        || array[hid]
        || coalesce(old_order[insertion + 1:cardinality(old_order)], '{}');
      ix := array_position(
        extended,
        old_order[(((hs - anchor) % cardinality(old_order) + cardinality(old_order)) % cardinality(old_order)) + 1]
      ) - 1;
      if input_day <= he then
        tour_id := extended[((ix + (input_day - hs)) % cardinality(extended) + cardinality(extended)) % cardinality(extended) + 1];
        phase := array_position(old_order, tour_id) - 1;
      else
        next_ix := ((ix + (he - hs + 1)) % cardinality(extended) + cardinality(extended)) % cardinality(extended) + 1;
        if extended[next_ix] = hid then
          next_ix := next_ix % cardinality(extended) + 1;
        end if;
        phase := (array_position(old_order, extended[next_ix]) - 1 + (input_day - he - 1)) % cardinality(old_order);
      end if;
    end if;
  end if;

  tour_id := coalesce(
    month_data->'tourOverrides'->>key,
    case when phase is null then hid else new_order[phase + 1] end
  );
  if month_data->'tourOverrides' ? key then
    roster := base;
  end if;

  for tour in select value from jsonb_array_elements(roster->'tours') loop
    if tour->>'id' = tour_id then
      for item in select value from jsonb_array_elements(tour->'doctorIds') loop
        for doctor in select value from jsonb_array_elements(roster->'doctors') loop
          if doctor->>'id' = item#>>'{}' then
            names := array_append(names, doctor->>'name');
            exit;
          end if;
        end loop;
      end loop;
      exit;
    end if;
  end loop;

  return names;
end $$;

revoke all on function public.rotation_doctors_for_date(date, jsonb, jsonb) from public;
grant execute on function public.rotation_doctors_for_date(date, jsonb, jsonb) to anon, authenticated;

create or replace function public.save_holiday_periods_by_email(
  input_email text,
  input_periods jsonb,
  expected_updated_at timestamptz
) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.schedule_base%rowtype;
  config jsonb;
  existing_periods jsonb;
  sorted_periods jsonb := '[]'::jsonb;
  earliest date;
  item jsonb;
  prev_end date := null;
  p_start date;
  p_end date;
  ins integer;
  doc_count integer;
  doc_distinct integer;
  frozen_count integer;
  matched_frozen integer;
  stamp timestamptz;
begin
  if not coalesce(public.is_schedule_editor(input_email), false) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into saved from public.schedule_base where id = 'default' for update;
  if not found or saved.updated_at is distinct from expected_updated_at then
    raise exception 'schedule_conflict' using errcode = 'P0001';
  end if;

  if input_periods is null or jsonb_typeof(input_periods) <> 'array' then
    raise exception 'invalid_holiday_periods';
  end if;

  for item in select value from jsonb_array_elements(input_periods) loop
    if length(trim(coalesce(item->>'id', ''))) = 0
       or length(trim(coalesce(item->>'name', ''))) = 0
       or length(trim(coalesce(item->>'tourName', ''))) = 0 then
      raise exception 'invalid_holiday_period_fields';
    end if;

    if coalesce(item->>'startDate', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(item->>'endDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid_holiday_period_dates';
    end if;

    p_start := (item->>'startDate')::date;
    p_end := (item->>'endDate')::date;
    if p_start > p_end then
      raise exception 'holiday_period_start_after_end';
    end if;

    ins := (item->>'insertionIndex')::int;
    if ins is null or ins < 0 or ins > 4 then
      raise exception 'invalid_holiday_insertion_index';
    end if;

    if jsonb_typeof(item->'doctors') <> 'array' then
      raise exception 'invalid_holiday_doctors';
    end if;

    select count(*), count(distinct lower(trim(value)))
    into doc_count, doc_distinct
    from jsonb_array_elements_text(item->'doctors') as value
    where length(trim(value)) > 0;

    if doc_count <> jsonb_array_length(item->'doctors')
       or doc_count < 1
       or doc_count > 6
       or doc_distinct <> doc_count then
      raise exception 'invalid_holiday_doctors';
    end if;
  end loop;

  if (
    select count(distinct trim(value->>'id'))
    from jsonb_array_elements(input_periods) as value
  ) <> jsonb_array_length(input_periods) then
    raise exception 'duplicate_holiday_period_id';
  end if;

  select coalesce(jsonb_agg(value order by (value->>'startDate')::date asc), '[]'::jsonb)
  into sorted_periods
  from jsonb_array_elements(input_periods) as value;

  for item in select value from jsonb_array_elements(sorted_periods) loop
    p_start := (item->>'startDate')::date;
    p_end := (item->>'endDate')::date;
    if prev_end is not null and p_start <= prev_end then
      raise exception 'overlapping_holiday_periods';
    end if;
    prev_end := p_end;
  end loop;

  config := saved.data->'rotationConfig';
  if config is null then
    config := jsonb_build_object(
      'baseline',
      jsonb_build_object(
        'doctors', saved.data->'doctors',
        'tours', saved.data->'tours',
        'tourOrder', saved.data->'tourOrder',
        'rotationStartDate', saved.data->'rotationStartDate',
        'holidaySchedule', saved.data->'holidaySchedule'
      ),
      'versions',
      '[]'::jsonb
    );
  end if;

  existing_periods := coalesce(config->'holidayPeriods', '[]'::jsonb);
  earliest := (date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') + interval '1 month')::date;

  select count(*)
  into frozen_count
  from jsonb_array_elements(existing_periods) as e
  where (e->>'startDate')::date < earliest;

  select count(*)
  into matched_frozen
  from jsonb_array_elements(existing_periods) as e
  join jsonb_array_elements(sorted_periods) as n
    on trim(e->>'id') = trim(n->>'id')
   and trim(e->>'name') = trim(n->>'name')
   and (e->>'startDate')::date = (n->>'startDate')::date
   and (e->>'endDate')::date = (n->>'endDate')::date
   and trim(e->>'tourName') = trim(n->>'tourName')
   and (e->>'insertionIndex')::int = (n->>'insertionIndex')::int
   and (e->'doctors') = (n->'doctors')
  where (e->>'startDate')::date < earliest;

  if matched_frozen <> frozen_count then
    raise exception 'frozen_holiday_period_immutable' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(sorted_periods) as n
    where (n->>'startDate')::date < earliest
      and not exists (
        select 1
        from jsonb_array_elements(existing_periods) as e
        where trim(e->>'id') = trim(n->>'id')
          and (e->>'startDate')::date < earliest
      )
  ) then
    raise exception 'holiday_period_in_frozen_month' using errcode = 'P0001';
  end if;

  update public.schedule_base
  set data = saved.data || jsonb_build_object(
    'rotationConfig',
    config || jsonb_build_object('holidayPeriods', sorted_periods)
  )
  where id = 'default'
  returning updated_at into stamp;

  return stamp;
end $$;

revoke all on function public.save_holiday_periods_by_email(text, jsonb, timestamptz) from public;
grant execute on function public.save_holiday_periods_by_email(text, jsonb, timestamptz) to anon, authenticated;
