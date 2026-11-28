-- Pilot-readiness security check. Runs against a database that has the migrations
-- (and ideally the sample seed). Proves that a signed-out visitor and a signed-in
-- email that is NOT on the staff list can't read or change anything.
-- Run locally:  npm run test:rls     (everything happens inside a transaction that is rolled back)
\set ON_ERROR_STOP on
begin;

-- 0) Every table in public has RLS switched on.
do $$
declare r record; bad text := '';
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity loop
    bad := bad || r.relname || ' ';
  end loop;
  if bad <> '' then raise exception 'FAIL: RLS is off on: %', bad; end if;
  raise notice 'PASS: row-level security is on for every public table';
end $$;

-- Test fixtures: one staff member, one admin (rolled back at the end).
insert into public.allowed_staff (email, role) values ('rls-staff@example.org', 'staff'), ('rls-admin@example.org', 'admin')
  on conflict do nothing;

-- Helper: run a statement as a given role/email and report what happened.
create function pg_temp.try(p_role text, p_email text, p_sql text) returns text language plpgsql as $$
declare n bigint; res text;
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims', case when p_email is null then '' else json_build_object('email', p_email, 'role', p_role)::text end, true);
  begin
    if p_sql ilike 'select%' then execute 'select count(*) from (' || p_sql || ') q where q::text is not null' into n; res := 'rows:' || n;
    else execute p_sql; get diagnostics n = row_count; res := 'changed:' || n; end if;
  exception when others then res := 'denied';
  end;
  reset role;
  return res;
end $$;

-- 1) and 2) Signed-out visitor (anon) and a non-allowed email: every table.
do $$
declare t record; who record; r text; col text;
begin
  for who in select * from (values ('anon', null::text), ('authenticated', 'stranger@gmail.com')) v(role, email) loop
    for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r' order by 1 loop
      r := pg_temp.try(who.role, who.email, format('select * from public.%I', t.relname));
      if r not in ('denied', 'rows:0') then raise exception 'FAIL: % can read % (%)', coalesce(who.email, 'signed-out'), t.relname, r; end if;
      select a.attname into col from pg_attribute a where a.attrelid = ('public.' || t.relname)::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum limit 1;
      r := pg_temp.try(who.role, who.email, format('update public.%I set %I = %I', t.relname, col, col));
      if r not in ('denied', 'changed:0') then raise exception 'FAIL: % can update % (%)', coalesce(who.email, 'signed-out'), t.relname, r; end if;
      r := pg_temp.try(who.role, who.email, format('delete from public.%I', t.relname));
      if r not in ('denied', 'changed:0') then raise exception 'FAIL: % can delete from % (%)', coalesce(who.email, 'signed-out'), t.relname, r; end if;
    end loop;
    -- Inserts that would matter most
    foreach r in array array[
      $q$insert into public.allowed_staff (email, role) values ('stranger@gmail.com', 'admin')$q$,
      $q$insert into public.households (name) values ('x')$q$,
      $q$insert into public.feedback (screen, note) values ('x', 'x')$q$,
      $q$insert into public.team (name) values ('x')$q$,
      $q$insert into public.app_settings (id) values (true)$q$,
      $q$insert into public.activity (email, kind) values ('x', 'open')$q$] loop
      if pg_temp.try(who.role, who.email, r) <> 'denied' then raise exception 'FAIL: % could run: %', coalesce(who.email, 'signed-out'), r; end if;
    end loop;
    -- Functions
    foreach r in array array[
      $q$select public.delete_all_pilot_data('DELETE ALL PILOT DATA')$q$,
      $q$select public.delete_sample_data()$q$,
      $q$select public.import_f1('{"households":[{"f1_household_id":"x","people":[]}]}')$q$,
      $q$select public.weekly_digest(null)$q$,
      $q$select public.weekly_digest('wrong-token')$q$,
      $q$select public.claim_digest_run('wrong-token', current_date)$q$,
      $q$select * from private.secrets$q$] loop
      if pg_temp.try(who.role, who.email, r) <> 'denied' then raise exception 'FAIL: % could run: %', coalesce(who.email, 'signed-out'), r; end if;
    end loop;
    raise notice 'PASS: % cannot read, change or delete any table, or run admin functions', coalesce(who.email, 'signed-out visitor');
  end loop;
end $$;

-- 3) Staff (not admin) cannot promote themselves or use admin-only functions.
do $$
declare r text;
begin
  foreach r in array array[
    $q$insert into public.allowed_staff (email, role) values ('friend@gmail.com', 'staff')$q$,
    $q$select public.delete_all_pilot_data('DELETE ALL PILOT DATA')$q$,
    $q$select public.import_f1('{"households":[]}')$q$,
    $q$select public.delete_sample_data()$q$,
    $q$select public.weekly_digest(null)$q$] loop
    if pg_temp.try('authenticated', 'rls-staff@example.org', r) <> 'denied' then raise exception 'FAIL: staff could run: %', r; end if;
  end loop;
  r := pg_temp.try('authenticated', 'rls-staff@example.org', $q$update public.allowed_staff set role = 'admin' where email = 'rls-staff@example.org'$q$);
  if r not in ('denied', 'changed:0') then raise exception 'FAIL: staff promoted themselves (%)', r; end if;
  r := pg_temp.try('authenticated', 'rls-staff@example.org', 'select * from public.feedback');
  if r <> 'rows:0' then raise exception 'FAIL: staff can read feedback (%)', r; end if;
  r := pg_temp.try('authenticated', 'rls-staff@example.org', 'select * from public.activity');
  if r <> 'rows:0' then raise exception 'FAIL: staff can read usage logs (%)', r; end if;
  -- staff CAN do their job
  r := pg_temp.try('authenticated', 'rls-staff@example.org', 'select * from public.shepherd_notes');
  if r = 'denied' then raise exception 'FAIL: staff cannot read shepherd notes'; end if;
  r := pg_temp.try('authenticated', 'rls-staff@example.org', $q$insert into public.households (name) values ('RLS test')$q$);
  if r <> 'changed:1' then raise exception 'FAIL: staff cannot add a household (%)', r; end if;
  raise notice 'PASS: staff can work but cannot use admin powers, read feedback or usage logs';
end $$;

-- 4) Admin powers work, and step_events can only be written by the trigger.
do $$
declare r text;
begin
  r := pg_temp.try('authenticated', 'rls-admin@example.org', $q$select public.weekly_digest(null)$q$);
  if r <> 'rows:1' then raise exception 'FAIL: admin cannot preview weekly email (%)', r; end if;
  r := pg_temp.try('authenticated', 'rls-admin@example.org', $q$insert into public.step_events (next_step_id, to_status) select id, 'done' from public.next_steps limit 1$q$);
  if r <> 'denied' then raise exception 'FAIL: step history can be forged (%)', r; end if;
  r := pg_temp.try('authenticated', 'rls-admin@example.org', $q$update public.step_events set to_status = 'done'$q$);
  if r not in ('denied', 'changed:0') then raise exception 'FAIL: step history can be edited (%)', r; end if;
  raise notice 'PASS: admin functions work; status history is append-only via the trigger';
end $$;

rollback;
\echo 'ALL RLS CHECKS PASSED'
