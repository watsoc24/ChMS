-- Next Step (Horizon Church) — pilot schema
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to read top to bottom: tables, then helper functions, then row-level security.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Staff and team
-- ---------------------------------------------------------------------------

-- People who can be assigned work: relationship managers (RMs) and shepherds.
create table public.team (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  is_rm       boolean not null default true,
  is_shepherd boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Who may sign in. Only these emails can get a magic link or see any data.
create table public.allowed_staff (
  email      text primary key check (email = lower(trim(email)) and email like '%_@_%'),
  role       text not null default 'staff' check (role in ('admin', 'staff')),
  team_id    uuid unique references public.team(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Config lists (editable by admin)
-- ---------------------------------------------------------------------------

create table public.next_step_types (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);

create table public.sources (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Congregant data
-- ---------------------------------------------------------------------------

create table public.households (
  id              uuid primary key default gen_random_uuid(),
  name            text not null default '',
  address         text not null default '',
  phone           text not null default '',
  email           text not null default '',
  service         text not null default '',
  rm_id           uuid references public.team(id) on delete set null,
  next_touch_on   date,
  next_touch_plan text not null default '',
  last_touch_on   date,                -- kept in sync from touches by a trigger
  f1_household_id text unique,         -- Fellowship One id, filled by the import (Prompt 4)
  is_sample       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.people (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  first_name    text not null default '',
  last_name     text not null default '',
  role          text not null default 'Adult' check (role in ('Head', 'Spouse', 'Adult', 'Child', 'Other')),
  birth_date    date,
  gender        text not null default '',
  member_status text not null default '',
  email         text not null default '',
  phone         text not null default '',
  shepherd_id   uuid references public.team(id) on delete set null,
  f1_person_id  text unique,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.people (household_id);

-- Kept in its own table so it can be locked down separately from contact details.
create table public.shepherd_notes (
  person_id  uuid primary key references public.people(id) on delete cascade,
  body       text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text
);

create type public.step_status as enum ('engage', 'set', 'land', 'done', 'lost');

create table public.next_steps (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references public.people(id) on delete cascade,
  type_id    uuid not null references public.next_step_types(id) on delete restrict,
  source_id  uuid references public.sources(id) on delete restrict,
  owner_id   uuid references public.team(id) on delete set null,  -- null = the person's shepherd
  status     public.step_status not null default 'engage',
  is_primary boolean not null default false,
  ask        text not null default '',
  due_on     date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.next_steps (person_id);
create unique index next_steps_one_primary on public.next_steps (person_id) where is_primary;

-- Every status change, written by a trigger. Staff can read but never edit it.
create table public.step_events (
  id           bigint generated always as identity primary key,
  next_step_id uuid not null references public.next_steps(id) on delete cascade,
  from_status  public.step_status,
  to_status    public.step_status not null,
  changed_at   timestamptz not null default now(),
  changed_by   text
);
create index on public.step_events (next_step_id);

create table public.touches (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  person_id    uuid references public.people(id) on delete set null,
  kind         text not null check (kind in ('Call', 'Text', 'Email', 'Coffee or meal', 'Home visit',
                                             'Prayed with', 'Sunday conversation', 'Card or note')),
  by_id        uuid references public.team(id) on delete set null,
  note         text not null default '',
  touched_on   date not null,
  created_at   timestamptz not null default now(),
  created_by   text
);
create index on public.touches (household_id);

-- Pilot feedback, with the screen it was sent from.
create table public.feedback (
  id         uuid primary key default gen_random_uuid(),
  screen     text not null,
  note       text not null check (length(trim(note)) > 0),
  created_by text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function public.current_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.allowed_staff s where s.email = public.current_email())
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.allowed_staff s where s.email = public.current_email() and s.role = 'admin')
$$;

-- Used by the login page before sending a link, so non-staff get a clear message.
create or replace function public.email_is_allowed(check_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.allowed_staff s where s.email = lower(trim(check_email)))
$$;

-- Supabase Auth hook ("Before User Created"): refuses to create an account for
-- any email that is not on the allowed staff list. Turn on in
-- Authentication → Hooks (see SETUP.md). Belt and braces with row-level security.
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.allowed_staff s
             where s.email = lower(trim(coalesce(event -> 'user' ->> 'email', '')))) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This email is not on the Next Step staff list.'));
end
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create trigger households_updated before update on public.households
  for each row execute function public.touch_updated_at();
create trigger people_updated before update on public.people
  for each row execute function public.touch_updated_at();
create trigger next_steps_updated before update on public.next_steps
  for each row execute function public.touch_updated_at();

create or replace function public.stamp_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := public.current_email();
  return new;
end
$$;
create trigger shepherd_notes_stamp before insert or update on public.shepherd_notes
  for each row execute function public.stamp_note();

create or replace function public.stamp_created_by() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := public.current_email();
  return new;
end
$$;
create trigger touches_stamp before insert on public.touches
  for each row execute function public.stamp_created_by();
create trigger feedback_stamp before insert on public.feedback
  for each row execute function public.stamp_created_by();

-- Record every next-step status change (including the first one).
create or replace function public.log_step_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.step_events (next_step_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, public.current_email());
  elsif new.status is distinct from old.status then
    insert into public.step_events (next_step_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, public.current_email());
  end if;
  return null;
end
$$;
create trigger next_steps_log_event after insert or update of status on public.next_steps
  for each row execute function public.log_step_event();

-- Keep households.last_touch_on equal to the latest logged touch.
create or replace function public.sync_last_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hid uuid := coalesce(new.household_id, old.household_id);
begin
  update public.households h
     set last_touch_on = (select max(t.touched_on) from public.touches t where t.household_id = hid)
   where h.id = hid;
  if tg_op = 'UPDATE' and old.household_id is distinct from new.household_id then
    update public.households h
       set last_touch_on = (select max(t.touched_on) from public.touches t where t.household_id = old.household_id)
     where h.id = old.household_id;
  end if;
  return null;
end
$$;
create trigger touches_sync after insert or update or delete on public.touches
  for each row execute function public.sync_last_touch();

-- Never leave the app without an admin.
create or replace function public.keep_one_admin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.allowed_staff where role = 'admin') then
    raise exception 'There must always be at least one admin.';
  end if;
  return null;
end
$$;
create trigger allowed_staff_keep_admin after update or delete on public.allowed_staff
  for each statement execute function public.keep_one_admin();

-- Make one next step primary for a person (or turn it off), atomically.
create or replace function public.set_primary_step(step_id uuid, make_primary boolean) returns void
language plpgsql security invoker set search_path = '' as $$
declare pid uuid;
begin
  select person_id into pid from public.next_steps where id = step_id;
  if pid is null then raise exception 'Next step not found'; end if;
  update public.next_steps set is_primary = false where person_id = pid and is_primary and id <> step_id;
  update public.next_steps set is_primary = make_primary where id = step_id;
end
$$;

-- PILOT SAFEGUARD: admin-only wipe of all congregant data.
-- Keeps the staff list, team, config lists and feedback so the app still works.
create or replace function public.delete_all_pilot_data(confirmation text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n_h int; n_p int;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can delete pilot data.';
  end if;
  if confirmation is distinct from 'DELETE ALL PILOT DATA' then
    raise exception 'Confirmation text did not match.';
  end if;
  select count(*) into n_h from public.households;
  select count(*) into n_p from public.people;
  -- Cascades to people, shepherd notes, next steps, step events and touches.
  delete from public.households where true;
  return jsonb_build_object('households', n_h, 'people', n_p);
end
$$;

-- ---------------------------------------------------------------------------
-- Row-level security: on for every table. Nothing is readable without signing
-- in as an allowed staff email. The public (anon) role gets no table access.
-- ---------------------------------------------------------------------------

alter table public.team            enable row level security;
alter table public.allowed_staff   enable row level security;
alter table public.next_step_types enable row level security;
alter table public.sources         enable row level security;
alter table public.households      enable row level security;
alter table public.people          enable row level security;
alter table public.shepherd_notes  enable row level security;
alter table public.next_steps      enable row level security;
alter table public.step_events     enable row level security;
alter table public.touches         enable row level security;
alter table public.feedback        enable row level security;

revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant  execute on function public.email_is_allowed(text) to anon, authenticated;
grant  execute on function public.is_staff(), public.is_admin(), public.current_email(),
                           public.set_primary_step(uuid, boolean),
                           public.delete_all_pilot_data(text) to authenticated;
-- The auth hook runs as Supabase's auth service, not as a signed-in user.
grant  usage on schema public to supabase_auth_admin;
grant  execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant  select on public.allowed_staff to supabase_auth_admin;
-- Trigger functions run with their own privileges; restore execute for triggers.
grant  execute on function public.touch_updated_at(), public.stamp_note(), public.stamp_created_by(),
                           public.log_step_event(), public.sync_last_touch(), public.keep_one_admin()
                           to authenticated;

-- Team: staff read; admin edits.
create policy team_read  on public.team for select to authenticated using (public.is_staff());
create policy team_admin on public.team for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Allowed staff: you can see your own row; admin sees and edits all.
create policy staff_self  on public.allowed_staff for select to authenticated using (email = public.current_email() or public.is_admin());
create policy staff_admin on public.allowed_staff for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy staff_auth_hook on public.allowed_staff for select to supabase_auth_admin using (true);

-- Config lists: staff read; admin edits.
create policy types_read  on public.next_step_types for select to authenticated using (public.is_staff());
create policy types_admin on public.next_step_types for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy src_read    on public.sources for select to authenticated using (public.is_staff());
create policy src_admin   on public.sources for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Congregant data: any signed-in staff member can read and edit.
create policy hh_staff    on public.households     for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy ppl_staff   on public.people         for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy notes_staff on public.shepherd_notes for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy steps_staff on public.next_steps     for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy touch_staff on public.touches        for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Step history: read-only for staff (written only by the trigger).
create policy events_read on public.step_events for select to authenticated using (public.is_staff());

-- Feedback: staff can send; only admin can read or clear it.
create policy fb_send  on public.feedback for insert to authenticated with check (public.is_staff());
create policy fb_admin on public.feedback for all    to authenticated using (public.is_admin()) with check (public.is_admin());
