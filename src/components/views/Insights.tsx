'use client';
import { useState } from 'react';
import { useStore } from '../Store';
import {
  ALLST, SEQ, addDays, allSteps, askedOn, catColor, daysBetween, daysSince, fiscalQuarter, fiscalYearQuarters, fmtD, isAdult,
  isOverdue, live, nameOf, owner, pct, people, plural, reached, scorecard, startedOn, statusOn, today, touchState, ymd,
  type Data, type PStep,
} from '@/lib/model';

export default function Insights() {
  const { d } = useStore();
  if (!d) return <p className="empty">Opening the register…</p>;
  return <><Scorecard d={d} /><Standard d={d} /></>;
}

function Scorecard({ d }: { d: Data }) {
  const { me } = useStore();
  const t = today(), start = d.settings[0]?.pilot_start || t;
  const X = allSteps(d), steps = X.map(x => x.s), sc = scorecard(steps, start, t);
  const week = Math.floor(Math.max(0, daysBetween(start, t)) / 7) + 1;
  const since = X.filter(x => startedOn(x.s) >= start);
  const bySrc = [...d.sources, { id: '', name: 'Not recorded', sort_order: 0 }].map(c => {
    const xs = since.filter(x => (x.s.source_id || '') === c.id);
    return { c, n: xs.length, asked: xs.filter(x => askedOn(x.s)).length, landed: xs.filter(x => x.s.status === 'done').length };
  }).filter(r => r.n);
  const secs = sc.medianLogSeconds;
  return <>
    <h2 className="hl">Pilot scorecard: week {week}, since {fmtD(start)}</h2>
    <div className="figs">
      <div><b>{sc.interests}</b><span>Interests logged</span></div>
      <div><b>{pct(sc.askIn7.n, sc.askIn7.of)}</b><span>Specific ask within 7 days ({sc.askIn7.n} of {sc.askIn7.of})</span></div>
      <div><b>{pct(sc.landed30.n, sc.landed30.of)}</b><span>Asks landed at 30 days ({sc.landed30.n} of {sc.landed30.of}; {sc.landed30.taking} taking the step)</span></div>
      <div><b>{secs == null ? '—' : secs < 60 ? Math.round(secs) + 's' : (secs / 60).toFixed(1) + 'm'}</b><span>Median time to log interest ({plural(sc.logTimed, 'timed log')})</span></div>
    </div>
    <p className="pre">&quot;Ask within 7 days&quot; counts interests at least a week old. &quot;Landed at 30 days&quot; counts asks made 30+ days ago that are now Landed, so it stays low early in an 8-week pilot.</p>
    <h3 className="sec">Where steps were lost <small>Since pilot start, by the status they were lost from</small></h3>
    {Object.keys(sc.lostFrom).length ? <p>{Object.entries(sc.lostFrom).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p> : <p className="empty">None lost yet.</p>}
    <h3 className="sec">Interests and landings by series <small>Steps started since pilot start</small></h3>
    {bySrc.length ? <div className="scroll"><table><thead><tr><th>Source or series</th><th className="n">Interests</th><th className="n">Asks made</th><th className="n">Landed</th></tr></thead>
      <tbody>{bySrc.map(r => <tr key={r.c.id || 'none'}><td>{r.c.name}</td><td className="n">{r.n}</td><td className="n">{r.asked}</td><td className="n">{r.landed}</td></tr>)}</tbody></table></div>
      : <p className="empty">No interests logged since the pilot started.</p>}
    {me.role === 'admin' && <Usage d={d} start={start} />}
    {me.role === 'admin' && <>
      <h3 className="sec">Feedback notes <small>{plural(d.feedback.length, 'note')}; manage them in Admin</small></h3>
      {d.feedback.length ? [...d.feedback].reverse().slice(0, 10).map(f => <div key={f.id} className="fbrow">
        <span className="sub">{fmtD(f.created_at.slice(0, 10))} · {f.created_by} · {f.screen.replace(/ \(.*\)$/, '')}</span><p>{f.note}</p></div>)
        : <p className="empty">No feedback yet.</p>}
    </>}
  </>;
}

/** Sign-ins and days the app was opened, per staff member per pilot week. */
function Usage({ d, start }: { d: Data; start: string }) {
  const t = today(), weeks = Math.min(12, Math.floor(Math.max(0, daysBetween(start, t)) / 7) + 1);
  const wkOf = (day: string) => Math.floor(daysBetween(start, day) / 7);
  const rows = d.staff.map(s => {
    const mine = d.activity.filter(a => a.email === s.email);
    const cells = Array.from({ length: weeks }, (_, w) => {
      const inW = mine.filter(a => { const day = ymd(new Date(a.at)); return day >= start && wkOf(day) === w; });
      return { days: new Set(inW.map(a => ymd(new Date(a.at)))).size, signIns: inW.filter(a => a.kind === 'sign_in').length };
    });
    return { s, cells };
  });
  return <>
    <h3 className="sec">Use per staff member per week <small>Days the app was opened (sign-ins)</small></h3>
    <div className="scroll"><table className="wk"><thead><tr><th>Staff</th>{Array.from({ length: weeks }, (_, w) => <th key={w}>Wk {w + 1}</th>)}</tr></thead>
      <tbody>{rows.map(({ s, cells }) => <tr key={s.email}><td>{nameOf(d.team, s.team_id, s.email)}</td>
        {cells.map((c, w) => <td key={w}>{c.days}{c.signIns ? ` (${c.signIns})` : ''}</td>)}</tr>)}</tbody></table></div>
    <p className="pre">Sign-ins stay valid for weeks, so &quot;days opened&quot; is the better measure of use.</p>
  </>;
}

function Standard({ d }: { d: Data }) {
  const t = today(), quarters = fiscalYearQuarters(t), cur = fiscalQuarter(t);
  const [ql, setQl] = useState(cur.label);
  const q = quarters.find(x => x.label === ql) || cur, qs = q.start, qe = q.end < t ? q.end : t;
  const H = d.list, A = people(d).filter(x => isAdult(x.m)), X = allSteps(d);
  const inQ = (s: PStep, st: 'done' | 'lost') => { const r = reached(s.s, st); return s.s.status === st && r >= qs && r <= q.end; };
  const landedQ = X.filter(x => inQ(x, 'done')), lostQ = X.filter(x => inQ(x, 'lost'));
  const openAt = (day: string) => X.filter(x => { const st = statusOn(x.s, day); return st === 'engage' || st === 'set' || st === 'land'; });
  const open = q.label === cur.label ? X.filter(x => live(x.s)) : openAt(qe);
  const withStep = A.filter(x => x.m.steps.some(live)).length, t30 = H.filter(h => h.last_touch_on && (daysSince(h.last_touch_on) ?? 99) <= 30).length;
  const cut = addDays(t, -30), setOld = X.filter(x => { const r = reached(x.s, 'set'); return r && r <= cut; }), setLanded = setOld.filter(x => x.s.status === 'done');
  const seqRows = [...SEQ.slice(0, 3).map(c => ({ c, n: open.filter(x => (q.label === cur.label ? x.s.status : statusOn(x.s, qe)) === c.id).length, note: q.label === cur.label ? 'open now' : 'open at quarter end' })),
    { c: SEQ[3], n: landedQ.length, note: q.label }, { c: ALLST[4], n: lostQ.length, note: q.label }];
  const max = Math.max(1, ...seqRows.map(r => r.n));
  const byQ = quarters.filter(x => x.start <= t).map(x => ({
    x, started: X.filter(s => startedOn(s.s) >= x.start && startedOn(s.s) <= x.end).length,
    open: (x.label === cur.label ? X.filter(s => live(s.s)) : openAt(x.end)).length,
    landed: X.filter(s => s.s.status === 'done' && reached(s.s, 'done') >= x.start && reached(s.s, 'done') <= x.end).length,
    lost: X.filter(s => s.s.status === 'lost' && reached(s.s, 'lost') >= x.start && reached(s.s, 'lost') <= x.end).length,
  }));
  const byCat = d.types.map(c => ({ c, o: open.filter(x => x.s.type_id === c.id).length, l: landedQ.filter(x => x.s.type_id === c.id).length, x: lostQ.filter(x => x.s.type_id === c.id).length }));
  const tm = d.team.map(tt => {
    const mine = H.filter(h => h.rm_id === tt.id), own = X.filter(x => live(x.s) && owner(x.m, x.s) === tt.id);
    return { t: tt, hh: mine.length, need: mine.filter(h => touchState(h) !== 'ok').length, own: own.length, od: own.filter(x => isOverdue(x.s, t)).length, land: landedQ.filter(x => owner(x.m, x.s) === tt.id).length };
  });
  return <>
    <h2 className="hl" style={{ marginTop: 36 }}>Fiscal year FY{String(q.fy % 100).padStart(2, '0')} (July–June)</h2>
    <div className="seg" role="group" aria-label="Quarter">{quarters.map(x =>
      <button key={x.label} aria-pressed={x.label === q.label} disabled={x.start > t} onClick={() => setQl(x.label)}>Q{x.q}</button>)}</div>
    <div className="figs" style={{ marginTop: 12 }}>
      <div><b>{open.length}</b><span>Open next steps{q.label === cur.label ? '' : ', end of ' + q.label}</span></div>
      <div><b>{landedQ.length}</b><span>Landed, {q.label}</span></div>
      <div><b>{lostQ.length}</b><span>Lost, {q.label}</span></div>
      <div><b>{pct(setLanded.length, setOld.length)}</b><span>Asks landed within 30 days (all time)</span></div>
      <div><b>{pct(withStep, A.length)}</b><span>Adults with an open next step</span></div>
      <div><b>{pct(t30, H.length)}</b><span>Households touched in 30 days</span></div>
    </div>
    <h3 className="sec">By quarter</h3>
    <div className="scroll"><table><thead><tr><th>Quarter</th><th className="n">New interests</th><th className="n">Open (end)</th><th className="n">Landed</th><th className="n">Lost</th></tr></thead>
      <tbody>{byQ.map(r => <tr key={r.x.label}><td>{r.x.label}</td><td className="n">{r.started}</td><td className="n">{r.open}</td><td className="n">{r.landed}</td><td className="n">{r.lost}</td></tr>)}</tbody></table></div>
    <h3 className="sec">After the cast <small>Engage → Set → Land, {q.label}</small></h3>
    {seqRows.map(({ c, n, note }) => <div key={c.id} className="frow"><span>{c.name} <span className="sub">{c.sub}</span></span>
      <span className="ft"><i className={'b-' + c.id} style={{ width: (100 * n / max).toFixed(1) + '%' }} /></span><span className="fn">{n}</span><span className="fm">{note}</span></div>)}
    <h3 className="sec">By next step <small>{q.label}</small></h3>
    <div className="scroll"><table><thead><tr><th>Next step</th><th className="n">Open</th><th className="n">Landed</th><th className="n">Lost</th></tr></thead>
      <tbody>{byCat.map(r => <tr key={r.c.id}><td><i className="dot" style={{ background: catColor(d.types, r.c.id) }} /> {r.c.name}</td><td className="n">{r.o}</td><td className="n">{r.l}</td><td className="n">{r.x}</td></tr>)}</tbody></table></div>
    <h3 className="sec">Caseloads <small>Now; landed in {q.label}</small></h3>
    {tm.length ? <div className="scroll"><table><thead><tr><th>Team member</th><th className="n">Households (RM)</th><th className="n">Need a touch</th><th className="n">Steps owned</th><th className="n">Overdue</th><th className="n">Landed</th></tr></thead>
      <tbody>{tm.map(r => <tr key={r.t.id}><td>{r.t.name}</td><td className="n">{r.hh}</td><td className="n">{r.need}</td><td className="n">{r.own}</td><td className="n">{r.od}</td><td className="n">{r.land}</td></tr>)}</tbody></table></div>
      : <p className="empty">Add team members in Admin to see caseloads.</p>}
    <p className="pre">&quot;Landed&quot; means someone confirmed the person is still connected 30 days after taking the step. A step&apos;s owner is its assigned owner, or the person&apos;s shepherd if none is set.</p>
  </>;
}
