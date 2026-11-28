-- Next Step — FAKE sample data for the pilot.
-- Every name, email, phone and address below is invented. No real congregants.
-- Paste into Supabase → SQL Editor → New query → Run, AFTER 0001_init.sql.
-- Running it twice does nothing the second time.

do $seed$
declare
  t_ids uuid[];
  type_ids uuid[];
  src_ids uuid[];
  lasts text[] := array['Abernathy','Bellamy','Castellano','Delacroix','Ellington','Fairbanks','Gallagher','Hartwell',
    'Iverson','Jasper','Kowalski','Lindqvist','Montoya','Nakamura','Okafor','Pemberton','Quintero','Rasmussen',
    'Sorensen','Thibodeaux','Underwood','Vasquez','Whitlock','Xiong','Yarborough','Zelenko','Ashby','Brannigan',
    'Cordova','Dunleavy','Esposito','Fontaine','Greer','Halvorsen','Ibarra','Jankowski','Kincaid','Larkspur',
    'Merriweather','Novak'];
  men   text[] := array['Aaron','Ben','Caleb','Derek','Eli','Felix','Gabe','Hank','Isaac','Jon','Kyle','Luke',
    'Mateo','Nate','Owen','Paul','Reed','Sam','Theo','Victor'];
  women text[] := array['Abby','Bella','Cara','Dana','Erin','Faith','Gwen','Hope','Ivy','Joy','Kate','Lena',
    'Maya','Nora','Olive','Piper','Rosa','Sara','Tess','Wren'];
  kids  text[] := array['Ada','Bo','Cole','Dot','Ezra','Finn','Gus','Hazel','June','Kit','Lily','Milo','Nell','Remy'];
  svcs  text[] := array['Equipping 8:30','Equipping 9:45','Exploring 11:00','Online','Mixed'];
  kinds text[] := array['Call','Text','Email','Coffee or meal','Home visit','Prayed with','Sunday conversation','Card or note'];
  asks  text[] := array['Coffee with Pastor Dan on Tuesday','Try the Thursday Bible study','Join the Alpha table on the 12th',
    'Serve on the welcome team one Sunday','Sign up for the marriage course','Meet about baptism after Equipping',''];
  seq   public.step_status[] := array['engage','set','land','done']::public.step_status[];
  h uuid; p uuid; s uuid; i int; k int; n_kids int; last text; f1 text; f2 text;
  adults uuid[]; final public.step_status; d date; days_back int; idx int;
begin
  if exists (select 1 from public.households where is_sample) then
    raise notice 'Sample data already present; nothing to do.';
    return;
  end if;
  perform setseed(0.2027);

  -- Team (fake staff names). Rename or replace these in Admin.
  if not exists (select 1 from public.team) then
    insert into public.team (name, is_rm, is_shepherd) values
      ('Dan Rivera', true, true), ('Priya Shah', true, true), ('Marcus Lee', true, false),
      ('Jenna Ortiz', true, true), ('Tom Becker', false, true), ('Grace Kim', false, true);
  end if;
  select array_agg(id order by created_at, name) into t_ids from public.team;

  if not exists (select 1 from public.next_step_types) then
    insert into public.next_step_types (name, sort_order)
    select n, o from unnest(array['Digging Deeper into the Bible','Exploring Questions about Faith',
      'Serving at Horizon or a Global Serving Trip','Relationship or Parenting Skills','Baptism'])
      with ordinality as x(n, o);
  end if;
  select array_agg(id order by sort_order) into type_ids from public.next_step_types;

  if not exists (select 1 from public.sources) then
    insert into public.sources (name, sort_order)
    select n, o from unnest(array['Exploring Sunday','Equipping Sunday','Response card','First-time guest',
      'Personal conversation','Exploring: It''s All Greek to Me','Exploring: The Rubik','Exploring: White Space',
      'Exploring: Surrounded','Exploring: Blood Drive','Exploring: Out of the Blue','Exploring: TED Talks of Jesus',
      'Exploring: Heavenly Christmas','Equipping: Ezra 7–10','Equipping: 2 Corinthians','Equipping: Genesis 25–36',
      'Equipping: Malachi']) with ordinality as x(n, o);
  end if;
  select array_agg(id order by sort_order) into src_ids from public.sources;

  for i in 1..40 loop
    last := lasts[i];
    f1 := men[1 + (i * 7) % 20];
    f2 := women[1 + (i * 11) % 20];
    adults := '{}';

    insert into public.households (name, address, phone, email, service, rm_id, is_sample,
                                   next_touch_on, next_touch_plan, created_at)
    values (
      case when random() < 0.75 then last || ', ' || f1 || ' & ' || f2 else last || ', ' || f2 end,
      (100 + i * 17) || ' Sample Lane, Springfield',
      '555-01' || lpad(i::text, 2, '0'),
      lower(last) || '@example.com',
      svcs[1 + floor(random() * 5)::int],
      case when random() < 0.9 then t_ids[1 + floor(random() * 4)::int] end,   -- first four are RMs
      true,
      case when random() < 0.35 then current_date + (floor(random() * 10)::int - 4) end,
      case when random() < 0.5 then 'Check in after the series ends' else '' end,
      now() - interval '90 days')
    returning id into h;

    -- Adults
    if position('&' in (select name from public.households where id = h)) > 0 then
      insert into public.people (household_id, first_name, last_name, role, birth_date, email, phone, shepherd_id, member_status)
      values (h, f1, last, 'Head', current_date - (30 + floor(random() * 35)::int) * 365, lower(f1 || '.' || last) || '@example.com',
              '555-02' || lpad(i::text, 2, '0'), case when random() < 0.8 then t_ids[1 + floor(random() * 6)::int] end, 'Member')
      returning id into p; adults := adults || p;
      insert into public.people (household_id, first_name, last_name, role, birth_date, email, phone, shepherd_id, member_status)
      values (h, f2, last, 'Spouse', current_date - (30 + floor(random() * 35)::int) * 365, lower(f2 || '.' || last) || '@example.com',
              '555-03' || lpad(i::text, 2, '0'), case when random() < 0.8 then t_ids[1 + floor(random() * 6)::int] end, 'Member')
      returning id into p; adults := adults || p;
    else
      insert into public.people (household_id, first_name, last_name, role, birth_date, email, phone, shepherd_id, member_status)
      values (h, f2, last, 'Head', current_date - (22 + floor(random() * 50)::int) * 365, lower(f2 || '.' || last) || '@example.com',
              '555-04' || lpad(i::text, 2, '0'), case when random() < 0.8 then t_ids[1 + floor(random() * 6)::int] end, 'Attender')
      returning id into p; adults := adults || p;
    end if;

    -- Children
    n_kids := floor(random() * 3.5)::int;
    for k in 1..n_kids loop
      insert into public.people (household_id, first_name, last_name, role, birth_date)
      values (h, kids[1 + (i + k * 5) % 14], last, 'Child', current_date - (2 + floor(random() * 14)::int) * 365);
    end loop;

    -- A sample shepherd note on some adults
    if random() < 0.4 then
      insert into public.shepherd_notes (person_id, body)
      values (adults[1], 'SAMPLE NOTE: asked for prayer about a job change. Follow up next month.');
    end if;

    -- Touches (history)
    for k in 1..floor(random() * 4)::int loop
      insert into public.touches (household_id, person_id, kind, by_id, note, touched_on)
      values (h, case when random() < 0.5 then adults[1] end, kinds[1 + floor(random() * 8)::int],
              t_ids[1 + floor(random() * 6)::int],
              case when random() < 0.6 then 'Sample touch note. Doing well; kids settling into school.' else '' end,
              current_date - floor(random() * 60)::int);
    end loop;

    -- Next steps with a believable status history
    foreach p in array adults loop
      continue when random() < 0.35;
      for k in 1..(1 + floor(random() * 1.6)::int) loop
        final := (array['engage','engage','set','set','land','land','done','lost']::public.step_status[])[1 + floor(random() * 8)::int];
        days_back := 5 + floor(random() * 80)::int;
        insert into public.next_steps (person_id, type_id, source_id, owner_id, status, ask, created_at)
        values (p, type_ids[1 + floor(random() * array_length(type_ids, 1))::int],
                case when random() < 0.8 then src_ids[1 + floor(random() * array_length(src_ids, 1))::int] end,
                case when random() < 0.7 then t_ids[1 + floor(random() * 6)::int] end,
                final,
                case when final = 'engage' then '' else asks[1 + floor(random() * 6)::int] end,
                now() - days_back * interval '1 day')
        on conflict do nothing
        returning id into s;
        continue when s is null;

        -- Replace the "today" event the trigger wrote with a backdated chain.
        delete from public.step_events where next_step_id = s;
        d := current_date - days_back;
        idx := 1;
        insert into public.step_events (next_step_id, from_status, to_status, changed_at, changed_by)
        values (s, null, 'engage', d + time '10:00', 'sample');
        if final <> 'engage' then
          loop
            exit when final = 'lost' and idx >= 1 + floor(random() * 2)::int;
            exit when final <> 'lost' and seq[idx] = final;
            d := least(current_date, d + 2 + floor(random() * 12)::int);
            insert into public.step_events (next_step_id, from_status, to_status, changed_at, changed_by)
            values (s, seq[idx], seq[idx + 1], d + time '10:00', 'sample');
            idx := idx + 1;
          end loop;
          if final = 'lost' then
            d := least(current_date, d + 3 + floor(random() * 10)::int);
            insert into public.step_events (next_step_id, from_status, to_status, changed_at, changed_by)
            values (s, seq[idx], 'lost', d + time '10:00', 'sample');
          end if;
        end if;
        update public.next_steps
           set due_on = case final when 'engage' then d + 3 when 'set' then d + 7 when 'land' then d + 30 end
         where id = s;
      end loop;
      -- Mark one open step as primary for this person
      update public.next_steps set is_primary = true
       where id = (select id from public.next_steps where person_id = p and status not in ('done','lost')
                   order by created_at limit 1);
    end loop;
  end loop;

  raise notice 'Sample data added: % households, % people, % next steps.',
    (select count(*) from public.households), (select count(*) from public.people), (select count(*) from public.next_steps);
end
$seed$;
