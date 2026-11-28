-- Next Step — pilot features: settings, usage tracking, F1 import, weekly email.
-- Paste into Supabase → SQL Editor → New query → Run (after 0001_init.sql).

-- ---------------------------------------------------------------------------
-- Default lists (so they exist even without the sample data)
-- ---------------------------------------------------------------------------
insert into public.next_step_types (name, sort_order)
select n, o from unnest(array['Digging Deeper into the Bible','Exploring Questions about Faith',
  'Serving at Horizon or a Global Serving Trip','Relationship or Parenting Skills','Baptism']) with ordinality as x(n, o)
where not exists (select 1 from public.next_step_types);

insert into public.sources (name, sort_order)
select n, o from unnest(array['Exploring Sunday','Equipping Sunday','Response card','First-time guest',
  'Personal conversation','Exploring: It''s All Greek to Me','Exploring: The Rubik','Exploring: White Space',
  'Exploring: Surrounded','Exploring: Blood Drive','Exploring: Out of the Blue','Exploring: TED Talks of Jesus',
  'Exploring: Heavenly Christmas','Equipping: Ezra 7–10','Equipping: 2 Corinthians','Equipping: Genesis 25–36',
  'Equipping: Malachi']) with ordinality as x(n, o)
where not exists (select 1 from public.sources);

-- ---------------------------------------------------------------------------
-- App settings (one row)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id           boolean primary key default true check (id),
  pilot_start  date not null default current_date,
  weekly_email boolean not null default true,
  time_zone    text not null default 'America/Chicago',
  updated_at   timestamptz not null default now()
);
insert into public.app_settings (id) values (true) on conflict do nothing;
alter table public.app_settings enable row level security;
create policy settings_read  on public.app_settings for select to authenticated using (public.is_staff());
create policy settings_admin on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Usage tracking for the pilot scorecard (sign-ins and days the app was opened)
-- ---------------------------------------------------------------------------
create table public.activity (
  id    bigint generated always as identity primary key,
  email text not null,
  kind  text not null check (kind in ('sign_in', 'open')),
  at    timestamptz not null default now()
);
create index on public.activity (email, at);
alter table public.activity enable row level security;
create policy activity_admin on public.activity for select to authenticated using (public.is_admin());

create or replace function public.record_activity(kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare e text := public.current_email();
begin
  if not public.is_staff() or kind not in ('sign_in', 'open') then return; end if;
  if kind = 'open' and exists (select 1 from public.activity a
      where a.email = e and a.kind = 'open' and a.at > now() - interval '1 hour') then
    return;
  end if;
  insert into public.activity (email, kind) values (e, kind);
end
$$;

-- How long "Log interest" took, in seconds (for the scorecard's median).
alter table public.next_steps add column log_seconds int check (log_seconds >= 0);

-- ---------------------------------------------------------------------------
-- Fellowship One import (admin only). One call, one transaction.
-- Matches households on F1 Household ID and people on F1 Individual ID (or, for
-- a person with no ID, first+last name within the household). Updates contact
-- details only. Never touches RM, shepherd, next steps, notes or touches.
-- ---------------------------------------------------------------------------
create or replace function public.import_f1(payload jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  hh jsonb; p jsonb; hid uuid; pid uuid;
  n_hh_new int := 0; n_hh_upd int := 0; n_p_new int := 0; n_p_upd int := 0;
begin
  if not public.is_admin() then raise exception 'Only an admin can import.'; end if;
  for hh in select * from jsonb_array_elements(payload -> 'households') loop
    if coalesce(hh ->> 'f1_household_id', '') = '' then raise exception 'Every household needs an ID.'; end if;
    select id into hid from public.households where f1_household_id = hh ->> 'f1_household_id';
    if hid is null then
      insert into public.households (f1_household_id, name, address, phone, email, service)
      values (hh ->> 'f1_household_id', coalesce(hh ->> 'name', ''), coalesce(hh ->> 'address', ''),
              coalesce(hh ->> 'phone', ''), coalesce(hh ->> 'email', ''), coalesce(hh ->> 'service', ''))
      returning id into hid;
      n_hh_new := n_hh_new + 1;
    else
      update public.households set
        address = coalesce(nullif(hh ->> 'address', ''), address),
        phone   = coalesce(nullif(hh ->> 'phone', ''), phone),
        email   = coalesce(nullif(hh ->> 'email', ''), email)
      where id = hid;
      n_hh_upd := n_hh_upd + 1;
    end if;

    for p in select * from jsonb_array_elements(coalesce(hh -> 'people', '[]'::jsonb)) loop
      pid := null;
      if coalesce(p ->> 'f1_person_id', '') <> '' then
        select id into pid from public.people where f1_person_id = p ->> 'f1_person_id';
      end if;
      if pid is null then
        select id into pid from public.people
         where household_id = hid and f1_person_id is null
           and lower(first_name) = lower(coalesce(p ->> 'first_name', ''))
           and lower(last_name) = lower(coalesce(p ->> 'last_name', ''))
         limit 1;
      end if;
      if pid is null then
        insert into public.people (household_id, f1_person_id, first_name, last_name, role, birth_date,
                                   member_status, email, phone, gender)
        values (hid, nullif(p ->> 'f1_person_id', ''), coalesce(p ->> 'first_name', ''), coalesce(p ->> 'last_name', ''),
                coalesce(nullif(p ->> 'role', ''), 'Adult'), nullif(p ->> 'birth_date', '')::date,
                coalesce(p ->> 'member_status', ''), coalesce(p ->> 'email', ''), coalesce(p ->> 'phone', ''),
                coalesce(p ->> 'gender', ''));
        n_p_new := n_p_new + 1;
      else
        update public.people set
          household_id  = hid,
          f1_person_id  = coalesce(nullif(p ->> 'f1_person_id', ''), f1_person_id),
          first_name    = coalesce(nullif(p ->> 'first_name', ''), first_name),
          last_name     = coalesce(nullif(p ->> 'last_name', ''), last_name),
          role          = case when (p ->> 'role_from_position')::boolean then coalesce(nullif(p ->> 'role', ''), role) else role end,
          birth_date    = coalesce(nullif(p ->> 'birth_date', '')::date, birth_date),
          member_status = coalesce(nullif(p ->> 'member_status', ''), member_status),
          email         = coalesce(nullif(p ->> 'email', ''), email),
          phone         = coalesce(nullif(p ->> 'phone', ''), phone),
          gender        = coalesce(nullif(p ->> 'gender', ''), gender)
        where id = pid;
        n_p_upd := n_p_upd + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('households_new', n_hh_new, 'households_updated', n_hh_upd,
                            'people_new', n_p_new, 'people_updated', n_p_upd);
end
$$;

-- Remove only the fake sample households (before importing real ones).
create or replace function public.delete_sample_data() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Only an admin can remove sample data.'; end if;
  delete from public.households where is_sample;
  get diagnostics n = row_count;
  return n;
end
$$;

-- ---------------------------------------------------------------------------
-- Weekly email. The scheduled job proves itself with a secret token kept in a
-- private schema the API can't see. Admins can also read it (for "send me a test").
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.secrets (name text primary key, value text not null);
insert into private.secrets (name, value)
values ('cron', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict do nothing;
create table private.digest_runs (week date primary key, sent_at timestamptz not null default now());

create or replace function public.weekly_digest(p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.app_settings; d date; wk date;
begin
  if not (public.is_admin() or (p_token is not null and p_token = (select value from private.secrets where name = 'cron'))) then
    raise exception 'Not allowed.';
  end if;
  select * into s from public.app_settings where id;
  d := (now() at time zone s.time_zone)::date;
  wk := d + 7;
  return jsonb_build_object(
    'enabled', s.weekly_email, 'today', d, 'time_zone', s.time_zone,
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'email', a.email, 'name', t.name,
        'steps', coalesce((
          select jsonb_agg(jsonb_build_object(
            'household_id', h.id, 'person', trim(p.first_name || ' ' || p.last_name), 'type', ty.name,
            'status', n.status, 'due_on', n.due_on, 'ask', n.ask, 'overdue', n.due_on < d) order by n.due_on)
          from public.next_steps n
          join public.people p on p.id = n.person_id
          join public.households h on h.id = p.household_id
          join public.next_step_types ty on ty.id = n.type_id
          where n.status in ('engage', 'set', 'land') and coalesce(n.owner_id, p.shepherd_id) = t.id
            and n.due_on is not null and n.due_on <= wk), '[]'::jsonb),
        'households', coalesce((
          select jsonb_agg(jsonb_build_object(
            'household_id', h.id, 'name', h.name, 'plan', h.next_touch_plan,
            'next_touch_on', h.next_touch_on, 'last_touch_on', h.last_touch_on,
            'state', case when h.next_touch_on is not null and h.next_touch_on <= wk then 'due'
                          when h.last_touch_on is null then 'never' else 'stale' end)
            order by h.next_touch_on nulls last, h.last_touch_on nulls first)
          from public.households h
          where h.rm_id = t.id
            and ((h.next_touch_on is not null and h.next_touch_on <= wk)
                 or h.last_touch_on is null or h.last_touch_on < d - 30)), '[]'::jsonb)
      ) order by t.name)
      from public.allowed_staff a join public.team t on t.id = a.team_id), '[]'::jsonb));
end
$$;

-- Returns true once per week, so a retried job never sends twice.
create or replace function public.claim_digest_run(p_token text, p_week date) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or p_token <> (select value from private.secrets where name = 'cron') then
    raise exception 'Not allowed.';
  end if;
  insert into private.digest_runs (week) values (p_week) on conflict do nothing;
  return found;
end
$$;

revoke execute on function public.record_activity(text), public.import_f1(jsonb), public.delete_sample_data(),
  public.weekly_digest(text), public.claim_digest_run(text, date) from public, anon;
grant execute on function public.record_activity(text), public.import_f1(jsonb), public.delete_sample_data(),
  public.weekly_digest(text) to authenticated;
-- The scheduled job calls these without a signed-in user; both demand the secret token.
grant execute on function public.weekly_digest(text), public.claim_digest_run(text, date) to anon;
revoke all on public.app_settings, public.activity from anon;
