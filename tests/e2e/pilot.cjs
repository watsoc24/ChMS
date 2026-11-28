/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script using the pre-installed Playwright */
// Pilot-readiness end-to-end check on iPhone-sized screens.
// Needs: local Supabase (`npx supabase start`) with migrations + seed, the app running on
// http://127.0.0.1:3000 (`npm run build && npm start -- -H 127.0.0.1`), .env.local pointing at
// local Supabase with SMTP 127.0.0.1:54325 and CRON_SECRET set, and admin@example.org (admin,
// linked to "Dan Rivera") + staff@example.org (staff, linked to "Priya Shah") in allowed_staff.
// Run: node tests/e2e/pilot.cjs   (uses the pre-installed Playwright)
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const APP = 'http://127.0.0.1:3000', MAIL = 'http://127.0.0.1:54324/api/v1';
const DB = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const OUT = process.env.E2E_OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const sql = q => execSync(`psql "${DB}" -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '../../.env.local'), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function mailTo(to, since = 0) {
  for (let i = 0; i < 30; i++) {
    const r = await (await fetch(`${MAIL}/search?query=${encodeURIComponent('to:' + to)}`)).json();
    const m = (r.messages || []).find(x => Date.parse(x.Created) >= since);
    if (m) return (await fetch(`${MAIL}/message/${m.ID}`)).json();
    await sleep(400);
  }
  return null;
}
async function signIn(browser, email, device) {
  const ctx = await browser.newContext({ ...device });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const t0 = Date.now();
  await p.goto(APP + '/login');
  await p.fill('input[name=email]', email); await p.click('text=Email me a sign-in link');
  await p.waitForSelector('text=Check your email');
  const m = await mailTo(email, t0 - 1000);
  await p.fill('input[name=code]', m.Text.match(/\b(\d{6})\b/)[1]);
  await p.click('button:has-text("Sign in")');
  await p.waitForSelector('h2.hl');
  return { ctx, p, errs };
}
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

(async () => {
  await fetch(`${MAIL}/messages`, { method: 'DELETE' });
  sql(`insert into allowed_staff(email,role,team_id) values ('admin@example.org','admin',(select id from team where name='Dan Rivera')),('staff@example.org','staff',(select id from team where name='Priya Shah')) on conflict (email) do update set role=excluded.role, team_id=excluded.team_id`);
  sql(`update app_settings set pilot_start = current_date - 21, weekly_email = true`);
  const browser = await chromium.launch();
  const iPhone = devices['iPhone 13'], SE = devices['iPhone SE'];

  // ---------- admin ----------
  const { p, errs } = await signIn(browser, 'admin@example.org', iPhone);
  check(await p.isVisible('.pilot'), 'Pilot label in header');
  const viewOpts = await p.$$eval('.bar select option', o => o.map(x => x.textContent));
  check(viewOpts[0] === 'Whole church' && viewOpts.some(x => x.includes('(me)')), 'admin can switch Today between me and whole church');
  check((await p.textContent('h2.hl')).startsWith('Dan,'), 'admin Today defaults to their own list');
  await p.screenshot({ path: OUT + '/01-today.png' });

  // Log interest, existing person: count taps and time
  sql(`update people set shepherd_id = (select id from team where name='Grace Kim') where first_name='Hank' and last_name='Abernathy'`);
  await p.reload(); await p.waitForSelector('h2.hl');
  let t0 = Date.now(), taps = 0;
  await p.click('text=Log interest'); taps++;
  await p.fill('.spotf input >> nth=0', 'Hank Ab');
  await p.click('.pick >> nth=0'); taps++;
  const ownerDefault = await p.$eval('.spotf select >> nth=1', s => s.options[s.selectedIndex].textContent);
  check(ownerDefault.startsWith('Their shepherd (Grace Kim)'), 'owner defaults to the person\'s shepherd');
  await p.click('.tchip:has-text("Baptism")'); taps++;
  await p.click('.spotf button:has-text("Log interest")'); taps++;
  await p.waitForSelector('#note');
  const secs = (Date.now() - t0) / 1000;
  check(/Baptism logged as Engage/.test(await p.textContent('#note span')), `log interest (existing person) in ${taps} taps + a few letters`);
  // New person with an ask → Set
  t0 = Date.now();
  await p.click('text=Log interest');
  await p.fill('.spotf input >> nth=0', 'Zelda Newcomer');
  await p.click('.tchip:has-text("Serving")');
  await p.fill('.spotf input[name=ask]', 'Welcome team Sunday');
  await p.click('.spotf button:has-text("Log interest")');
  await p.waitForSelector('#note:has-text("Zelda")');
  check(/logged as Set.*new household/.test(await p.textContent('#note span')), 'new name creates person + household and starts at Set when an ask is given');
  const z = sql(`select s.status, s.due_on - current_date, s.log_seconds is not null, (select string_agg(coalesce(from_status::text,'-')||'>'||to_status, ',' order by id) from step_events where next_step_id=s.id) from next_steps s join people p on p.id=s.person_id where p.first_name='Zelda'`);
  check(z === 'set|7|t|->engage,engage>set', `Set gets +7 days, timing recorded, history logged (${z})`);
  console.log(`  (automated timing: ${secs.toFixed(1)}s and ${((Date.now() - t0) / 1000).toFixed(1)}s, excluding human typing)`);

  // Board
  await p.click('nav >> text=Next steps'); await p.waitForSelector('.board');
  const heads = await p.$$eval('.col h3 .chip', h => h.map(x => x.textContent));
  check(heads.join() === 'Engage,Set,Land,Landed,Lost', 'board has one column per status');
  const od = await p.$('.nx.od');
  check(!!od && (await od.evaluate(e => getComputedStyle(e).color)) === 'rgb(180, 35, 24)', 'overdue dates are red');
  const card = await p.$('.col >> nth=0 >> .pc');
  check(!!(await card.$('.nm')) && !!(await card.$('.dot')), 'cards show name and type');
  const before = await p.$$eval('.col h3 b', b => b.map(x => +x.textContent));
  await p.click('.col >> nth=0 >> .mv button >> nth=0'); await sleep(1200);
  const after = await p.$$eval('.col h3 b', b => b.map(x => +x.textContent));
  check(after[0] === before[0] - 1 && after[1] === before[1] + 1, 'forward button moves a card Engage → Set');
  await p.click('.col >> nth=1 >> .mv button >> nth=1'); await sleep(1200);
  const back = await p.$$eval('.col h3 b', b => b.map(x => +x.textContent));
  check(back[0] === before[0] && back[1] === before[1], 'back button moves it back');
  const total = () => p.$$eval('.col h3 b', b => b.reduce((a, x) => a + +x.textContent, 0));
  const all = await total();
  await p.selectOption('.bar select >> nth=0', { label: 'Baptism' }); await sleep(200);
  const typeN = await total();
  await p.selectOption('.bar select >> nth=0', ''); await p.check('.bar input[type=checkbox]'); await sleep(200);
  const priN = await total();
  await p.uncheck('.bar input[type=checkbox]');
  await p.selectOption('.bar select >> nth=1', { label: 'Dan Rivera' }); await sleep(200);
  const ownN = await total();
  await p.selectOption('.bar select >> nth=1', ''); await p.selectOption('.bar select >> nth=2', { index: 1 }); await sleep(200);
  const srcN = await total();
  await p.selectOption('.bar select >> nth=2', '');
  check(typeN < all && priN < all && ownN < all && srcN < all, `filters narrow the board (type ${typeN}, primary ${priN}, owner ${ownN}, source ${srcN} of ${all})`);
  const lq = sql(`select count(*) from next_steps s where status in ('done','lost') and (select max(changed_at)::date from step_events e where e.next_step_id=s.id) < (case when extract(month from current_date)>=10 then make_date(extract(year from current_date)::int,10,1) when extract(month from current_date)>=7 then make_date(extract(year from current_date)::int,7,1) when extract(month from current_date)>=4 then make_date(extract(year from current_date)::int,4,1) else make_date(extract(year from current_date)::int,1,1) end)`);
  const closedAll = +sql(`select count(*) from next_steps where status in ('done','lost')`);
  check(after[3] + after[4] === closedAll - +lq, `Landed/Lost columns show this fiscal quarter only (${closedAll - lq} of ${closedAll})`);
  await p.screenshot({ path: OUT + '/02-board.png' });

  // Household: log a touch with "In two weeks", history newest first
  await p.click('nav >> text=Households'); await p.waitForSelector('.list .item');
  await p.click('.list .item >> nth=0'); await p.waitForSelector('#sheet'); await sleep(400);
  check(await p.isVisible('#sheet >> text=Relationship manager') && await p.isVisible('#sheet .mc >> text=Shepherd'), 'household shows RM, members and shepherds');
  await p.selectOption('form.logf select[name=nx]', '14');
  await p.fill('form.logf textarea', 'E2E touch'); await p.click('text=Log touch'); await sleep(1200);
  check((await p.textContent('#sheet .log li >> nth=0')).includes('E2E touch'), 'touch history is newest first');
  check(sql(`select next_touch_on - current_date from households where id in (select household_id from touches where note='E2E touch')`) === '14', 'next touch in two weeks sets the date');
  await p.screenshot({ path: OUT + '/03-household.png' });
  check(await noSideScroll(p), 'household sheet has no sideways scrolling');
  await p.click('button.x'); await sleep(300);

  // Import (fake CSV), fix a match, preview, save; then re-import keeps assignments
  await p.click('nav >> text=Admin'); await p.waitForSelector('text=Import from Fellowship One');
  await p.setInputFiles('input[type=file]', path.join(__dirname, '../fixtures/f1-sample.csv'));
  await p.waitForSelector('text=Preview');
  const matched = await p.$$eval('.map >> nth=0 >> select', s => s.map(x => x.value !== ''));
  check(matched.slice(0, 15).every(Boolean), 'all 15 Fellowship One columns auto-matched');
  const prev = await p.textContent('.impsum');
  check(/3 households, 5 people: 3 new, 0 already here.*3 rows skipped/.test(prev), 'preview: grouped by Household ID, Inactive/Deceased/Moved skipped');
  await p.selectOption('label:has(> span:text-is("Goes By")) select', ''); await sleep(100);
  check((await p.textContent('.impsum + .nx + .scroll table, .impsum ~ .scroll table')).includes('Robert (Head)'), 'fixing a column match updates the preview');
  await p.click('button:has-text("Import 3 households")'); await p.waitForSelector('#note:has-text("Imported")');
  check(/3 new and 0 updated households; 5 new/.test(await p.textContent('#note span')), 'import saved');
  sql(`update households set rm_id=(select id from team where name='Marcus Lee') where f1_household_id='F900'`);
  sql(`update people set shepherd_id=(select id from team where name='Tom Becker'), email='changed@example.com' where f1_person_id='9001'`);
  sql(`insert into next_steps(person_id,type_id) select id,(select id from next_step_types limit 1) from people where f1_person_id='9001'`);
  sql(`insert into shepherd_notes(person_id,body) select id,'keep me' from people where f1_person_id='9001'`);
  sql(`insert into touches(household_id,kind,touched_on) select id,'Call',current_date from households where f1_household_id='F900'`);
  await p.reload(); await p.waitForSelector('text=Import from Fellowship One');
  await p.setInputFiles('input[type=file]', path.join(__dirname, '../fixtures/f1-sample.csv'));
  await p.waitForSelector('text=Preview');
  check((await p.textContent('.impsum')).includes('0 new, 3 already here'), 're-import preview recognizes existing households');
  await p.click('button:has-text("Import 3 households")'); await p.waitForSelector('#note:has-text("Imported")');
  const kept = sql(`select (select t.name from households h join team t on t.id=h.rm_id where f1_household_id='F900')||'|'||(select t.name from people p join team t on t.id=p.shepherd_id where f1_person_id='9001')||'|'||(select count(*) from next_steps s join people p on p.id=s.person_id where f1_person_id='9001')||'|'||(select body from shepherd_notes n join people p on p.id=n.person_id where f1_person_id='9001')||'|'||(select count(*) from touches t join households h on h.id=t.household_id where f1_household_id='F900')||'|'||(select email from people where f1_person_id='9001')||'|'||(select count(*) from people where f1_person_id like '90%')`);
  check(kept === 'Marcus Lee|Tom Becker|1|keep me|1|bob.t@example.com|5', `re-import keeps RM, shepherd, steps, notes, touches; refreshes contact info; no duplicates (${kept})`);
  await p.screenshot({ path: OUT + '/04-admin.png' });

  // Weekly email: test send, then scheduled run
  let since = Date.now();
  await p.click('text=Email me my weekly list now'); await p.waitForSelector('#note:has-text("Sent")');
  const tm = await mailTo('admin@example.org', since);
  check(!!tm && /^Next Step this week/.test(tm.Subject) && tm.HTML.includes('/?h='), 'admin test email arrives with links into the app');
  since = Date.now();
  const unauth = await fetch(APP + '/api/digest');
  check(unauth.status === 401, 'scheduled email endpoint rejects callers without the secret');
  const r1 = await (await fetch(APP + '/api/digest', { headers: { authorization: 'Bearer ' + env.CRON_SECRET } })).json();
  check(r1.sent === 0, `scheduled run outside Monday 7 a.m. Central sends nothing (${r1.reason})`);
  sql(`delete from private.digest_runs`);
  const r2 = await (await fetch(APP + '/api/digest?force=1', { headers: { authorization: 'Bearer ' + env.CRON_SECRET } })).json();
  const r3 = await (await fetch(APP + '/api/digest?force=1', { headers: { authorization: 'Bearer ' + env.CRON_SECRET } })).json();
  const sm = await mailTo('staff@example.org', since);
  check(r2.sent >= 2 && !!sm && r3.sent === 0, `weekly email goes to each linked staff member once per week (sent ${r2.sent}; repeat: ${r3.reason})`);
  await p.uncheck('label.tog:has-text("On") input'); await sleep(800);
  sql(`delete from private.digest_runs`);
  const r4 = await (await fetch(APP + '/api/digest?force=1', { headers: { authorization: 'Bearer ' + env.CRON_SECRET } })).json();
  check(r4.sent === 0 && /turned off/.test(r4.reason), 'admin can turn the weekly email off');
  await p.check('label.tog:has-text("Off") input'); await sleep(800);
  if (sm) fs.writeFileSync(OUT + '/weekly-email.html', sm.HTML);

  // Insights
  await p.click('nav >> text=Insights'); await p.waitForSelector('.figs');
  const ins = await p.textContent('main');
  for (const s of ['Pilot scorecard', 'Specific ask within 7 days', 'Asks landed at 30 days', 'Where steps were lost', 'Interests and landings by series', 'Use per staff member per week', 'Median time to log interest', 'Feedback notes', 'By quarter', 'By next step', 'Caseloads'])
    check(ins.includes(s), 'Insights shows ' + s);
  await p.click('.seg button >> nth=0'); await sleep(200);
  check((await p.textContent('h3.sec:has-text("By next step")')).includes('Q1'), 'quarter picker switches the standard view');
  await p.screenshot({ path: OUT + '/05-insights.png', fullPage: true });

  // Export
  await p.click('nav >> text=Admin'); await p.waitForSelector('text=Delete all pilot data');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('a:has-text("Export all data (CSV)")')]);
  const zip = path.join(OUT, 'export.zip'); await dl.saveAs(zip);
  const listing = execSync(`unzip -l "${zip}"`).toString();
  check(['households.csv', 'people.csv', 'next_steps.csv', 'step_events.csv', 'touches.csv', 'shepherd_notes.csv', 'feedback.csv', 'next-steps-readable.csv'].every(f => listing.includes(f)), 'export downloads a zip of CSVs for every table');

  // ---------- staff ----------
  const S = await signIn(browser, 'staff@example.org', SE);
  check(!(await S.p.$('.bar select')), 'staff Today has no whole-church switch');
  check((await S.p.textContent('h2.hl')).startsWith('Priya,'), 'staff Today shows their own list');
  check(!(await S.p.$('nav >> text=Admin')), 'staff do not see Admin');
  check((await S.p.request.get(APP + '/api/export')).status() === 403, 'staff cannot export');
  for (const pg of ['/', '/steps', '/households', '/insights']) {
    await S.p.goto(APP + pg); await S.p.waitForSelector('main'); await sleep(500);
    check(await noSideScroll(S.p), `iPhone SE (375px) ${pg}: no sideways scrolling`);
  }
  await S.p.screenshot({ path: OUT + '/06-staff-se.png' });
  for (const pg of ['/', '/steps', '/households', '/insights', '/admin']) {
    await p.goto(APP + pg); await p.waitForSelector('main'); await sleep(500);
    check(await noSideScroll(p), `iPhone 13 (390px) ${pg}: no sideways scrolling`);
  }

  // Delete all (last)
  await p.goto(APP + '/admin'); await p.waitForSelector('text=Delete all pilot data');
  await p.fill('.dz input', 'DELETE ALL PILOT DATA'); await p.click('button.danger');
  await p.waitForSelector('#note:has-text("Deleted")');
  check(sql(`select (select count(*) from households)||'|'||(select count(*) from people)||'|'||(select count(*) from next_steps)||'|'||(select count(*) from step_events)||'|'||(select count(*) from touches)||'|'||(select count(*) from shepherd_notes)`) === '0|0|0|0|0|0', 'delete-all empties every congregant table');
  check(+sql(`select count(*) from allowed_staff`) >= 2 && +sql(`select count(*) from next_step_types`) === 5, 'delete-all keeps staff access and lists');

  check(errs.length === 0 && S.errs.length === 0, 'no browser errors' + (errs.length + S.errs.length ? ': ' + [...errs, ...S.errs].join(' | ') : ''));
  await browser.close();
  console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL E2E CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
