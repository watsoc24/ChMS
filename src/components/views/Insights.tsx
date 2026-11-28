'use client';
import { useStore } from '../Store';
import { ALLST, SEQ, addDays, allSteps, catColor, daysSince, fiscalQuarter, isAdult, live, owner, people, plural, reached, stOf, today, touchState } from '@/lib/model';

export default function Insights() {
  const { d } = useStore();
  if (!d) return <p className="empty">Opening the register…</p>;
  const H = d.list, A = people(d).filter(x => isAdult(x.m)), X = allSteps(d), q = fiscalQuarter(), qs = q.start;
  const pct = (a: number, b: number) => b ? Math.round(100 * a / b) + '%' : '—';
  const landedQ = X.filter(x => x.s.status === 'done' && reached(x.s, 'done') >= qs);
  const lostQ = X.filter(x => x.s.status === 'lost' && reached(x.s, 'lost') >= qs);
  const open = X.filter(x => live(x.s));
  const bapType = d.types.find(t => /baptism/i.test(t.name));
  const bap = bapType ? landedQ.filter(x => x.s.type_id === bapType.id).length : null;
  const withStep = A.filter(x => x.m.steps.some(live)).length, t30 = H.filter(h => h.last_touch_on && (daysSince(h.last_touch_on) ?? 99) <= 30).length;
  const waiting = open.filter(x => x.s.status === 'engage').length;
  const cut = addDays(today(), -30), setOld = X.filter(x => { const r = reached(x.s, 'set'); return r && r <= cut; }), setLanded = setOld.filter(x => x.s.status === 'done');
  const head = !X.length ? 'Insights appear once next steps are being logged.' : `${plural(landedQ.length, 'next step')} landed in ${q.label}; ${plural(waiting, 'interest')} still waiting for a specific ask.`;
  const seqRows = [...SEQ.slice(0, 3).map(c => ({ c, n: open.filter(x => x.s.status === c.id).length, note: 'open now' })),
    { c: SEQ[3], n: landedQ.length, note: 'this quarter' }, { c: ALLST[4], n: lostQ.length, note: 'this quarter' }];
  const max = Math.max(1, ...seqRows.map(r => r.n));
  const lostFrom: Record<string, number> = {};
  for (const x of lostQ) { const e = [...x.s.log].reverse().find(l => l.st === 'lost'); const k = stOf(e?.from).name; lostFrom[k] = (lostFrom[k] || 0) + 1; }
  const byCat = d.types.map(c => ({ c, o: open.filter(x => x.s.type_id === c.id).length, l: landedQ.filter(x => x.s.type_id === c.id).length, x: lostQ.filter(x => x.s.type_id === c.id).length }));
  const sparked = X.filter(x => x.s.log[0] && x.s.log[0].d >= qs);
  const bySrc = [...d.sources, { id: '', name: 'Not recorded', sort_order: 0 }].map(c => ({ c,
    n: sparked.filter(x => (x.s.source_id || '') === c.id).length, l: sparked.filter(x => (x.s.source_id || '') === c.id && x.s.status === 'done').length })).filter(r => r.n);
  const tm = d.team.map(t => { const mine = H.filter(h => h.rm_id === t.id), own = open.filter(x => owner(x.m, x.s) === t.id);
    return { t, hh: mine.length, need: mine.filter(h => touchState(h) !== 'ok').length, own: own.length, od: own.filter(x => x.s.due_on && x.s.due_on < today()).length, land: landedQ.filter(x => owner(x.m, x.s) === t.id).length }; });

  return <>
    <h2 className="hl">{head}</h2>
    <div className="figs">
      <div><b>{open.length}</b><span>Open next steps</span></div>
      <div><b>{landedQ.length}</b><span>Landed, {q.label}</span></div>
      <div><b>{lostQ.length}</b><span>Lost, {q.label}</span></div>
      {bap != null && <div><b>{bap}</b><span>Baptisms landed, {q.label}</span></div>}
      <div><b>{pct(setLanded.length, setOld.length)}</b><span>Asks landed within 30 days</span></div>
      <div><b>{pct(withStep, A.length)}</b><span>Adults with an open next step</span></div>
      <div><b>{pct(t30, H.length)}</b><span>Households touched in 30 days</span></div>
    </div>
    <h3 className="sec">After the cast <small>Where people are in Engage → Set → Land</small></h3>
    {seqRows.map(({ c, n, note }) => <div key={c.id} className="frow"><span>{c.name} <span className="sub">{c.sub}</span></span>
      <span className="ft"><i className={'b-' + c.id} style={{ width: (100 * n / max).toFixed(1) + '%' }} /></span><span className="fn">{n}</span><span className="fm">{note}</span></div>)}
    {lostQ.length > 0 && <p className="pre">Where we lost the fish this quarter: {Object.entries(lostFrom).map(([k, v]) => k + ' ' + v).join(' · ')}</p>}
    <h3 className="sec">By next step</h3>
    <div className="scroll"><table><thead><tr><th>Next step</th><th className="n">Open</th><th className="n">Landed {q.label}</th><th className="n">Lost {q.label}</th></tr></thead>
      <tbody>{byCat.map(r => <tr key={r.c.id}><td><i className="dot" style={{ background: catColor(d.types, r.c.id) }} /> {r.c.name}</td><td className="n">{r.o}</td><td className="n">{r.l}</td><td className="n">{r.x}</td></tr>)}</tbody></table></div>
    <h3 className="sec">What sparked interest <small>Steps started in {q.label}, by source or teaching series</small></h3>
    {bySrc.length ? <div className="scroll"><table><thead><tr><th>Source or series</th><th className="n">Interests</th><th className="n">Landed so far</th></tr></thead>
      <tbody>{bySrc.map(r => <tr key={r.c.id || 'none'}><td>{r.c.name}</td><td className="n">{r.n}</td><td className="n">{r.l}</td></tr>)}</tbody></table></div>
      : <p className="empty">No interests logged this quarter yet.</p>}
    <h3 className="sec">Caseloads</h3>
    {tm.length ? <div className="scroll"><table><thead><tr><th>Team member</th><th className="n">Households (RM)</th><th className="n">Need a touch</th><th className="n">Steps owned</th><th className="n">Follow-ups overdue</th><th className="n">Landed {q.label}</th></tr></thead>
      <tbody>{tm.map(r => <tr key={r.t.id}><td>{r.t.name}</td><td className="n">{r.hh}</td><td className="n">{r.need}</td><td className="n">{r.own}</td><td className="n">{r.od}</td><td className="n">{r.land}</td></tr>)}</tbody></table></div>
      : <p className="empty">Add team members in Admin to see caseloads.</p>}
    <p className="pre">Fiscal quarters follow Horizon&apos;s July–June year. &quot;Landed&quot; means someone confirmed the person is still connected 30 days after taking the step. A step&apos;s owner is its assigned owner, or the person&apos;s shepherd if none is set.</p>
  </>;
}
