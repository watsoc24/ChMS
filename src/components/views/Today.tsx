'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '../Store';
import { HHItem, StepItem } from '../Items';
import LogInterest from '../LogInterest';
import { Options, useSheet } from '../ui';
import { addDays, allSteps, fmtD, fullName, isOverdue, live, nameOf, owner, plural, reached, today, touchState } from '@/lib/model';

export default function Today() {
  const { d, me, viewer: chosen, setViewer, setF } = useStore();
  const [spot, setSpot] = useState(false);
  const router = useRouter();
  const { open } = useSheet();
  if (!d) return <p className="empty">Opening the register…</p>;
  const isAdmin = me.role === 'admin';
  // Staff always see their own list; admins can look at anyone's, or the whole church.
  const who = isAdmin ? chosen : (me.teamId || '');
  const bar = (
    <div className="bar">
      {isAdmin && <label className="fld"><span>Show the follow-up list for</span>
        <select value={who} onChange={e => setViewer(e.target.value)}>
          <option value="">Whole church</option>
          <Options list={d.team.map(t => [t.id, t.id === me.teamId ? `${t.name} (me)` : t.name])} />
        </select></label>}
      <button className="btn sun" onClick={() => setSpot(true)}>Log interest</button>
    </div>
  );
  const unlinked = !isAdmin && !me.teamId
    ? <p className="info">Your login isn&apos;t linked to your name on the team yet, so this shows the whole church. Ask your admin to link it in Admin → Staff access.</p> : null;
  if (!d.list.length && !spot) return <>{bar}
    <div className="cta"><div><h2 className="hl" style={{ margin: '0 0 6px' }}>Start by bringing in your people.</h2>
      <p className="sub" style={{ margin: 0 }}>Import a Fellowship One export in Admin, or add a household. After that, this page is each person&apos;s follow-up list.</p></div>
      <button className="btn sun" onClick={() => router.push(isAdmin ? '/admin' : '/households')}>{isAdmin ? 'Go to import' : 'Go to Households'}</button></div></>;

  const t = today(), wk = addDays(t, 7), ord = { due: 0, stale: 1, never: 2, ok: 3 };
  const due = allSteps(d).filter(x => live(x.s) && (!who || owner(x.m, x.s) === who) && x.s.due_on && x.s.due_on <= wk)
    .sort((a, b) => (+isOverdue(b.s, t) - +isOverdue(a.s, t)) || a.s.due_on!.localeCompare(b.s.due_on!));
  const overdue = due.filter(x => isOverdue(x.s, t)).length;
  const hs = d.list.filter(h => !who || h.rm_id === who).map(h => ({ h, s: touchState(h) })).filter(x => x.s !== 'ok')
    .sort((a, b) => ord[a.s] - ord[b.s] || String(a.h.next_touch_on || a.h.last_touch_on || '').localeCompare(String(b.h.next_touch_on || b.h.last_touch_on || '')));
  const t14 = addDays(t, -14);
  const wins = allSteps(d).filter(x => x.s.status === 'done' && reached(x.s, 'done') >= t14 && (!who || owner(x.m, x.s) === who));
  const name = who ? (nameOf(d.team, who).split(' ')[0] || 'Team') : 'Whole church';
  const head = due.length || hs.length
    ? `${name}, ${due.length ? plural(due.length, 'next-step follow-up') + ' this week' + (overdue ? ` (${overdue} overdue)` : '') : 'no next-step follow-ups this week'}${hs.length ? ` and ${plural(hs.length, 'household')} to touch` : ''}.`
    : `${name}, everyone in your care is up to date.`;
  const noOwn = allSteps(d).filter(x => live(x.s) && !owner(x.m, x.s)).length, noRM = d.list.filter(h => !h.rm_id).length;
  const go = (k: 'ow' | 'rm', path: string) => { setF({ [k]: 'none' }); router.push(path); };

  return <>
    {bar}
    {unlinked}
    {spot && <LogInterest onDone={() => setSpot(false)} />}
    <h2 className="hl">{head}</h2>
    {!who && (noOwn > 0 || noRM > 0) && <div className="row" style={{ marginBottom: 6 }}>
      {noOwn > 0 && <button className="btn" onClick={() => go('ow', '/steps')}>{plural(noOwn, 'next step')} with no owner</button>}
      {noRM > 0 && <button className="btn" onClick={() => go('rm', '/households')}>{plural(noRM, 'household')} without a relationship manager</button>}
    </div>}
    <h3 className="sec">Next-step follow-ups <small>{who ? 'Steps you own, due in the next 7 days, overdue first' : 'Whole church, due in the next 7 days'}</small></h3>
    {due.length ? <><div className="list">{due.slice(0, 40).map(x => <StepItem key={x.s.id} x={x} showOwner={!who} />)}</div>
      {due.length > 40 && <p className="more">{due.length - 40} more on the Next steps board.</p>}</>
      : <p className="empty">No follow-ups due. When someone shows interest, use Log interest.</p>}
    <h3 className="sec">Households to touch <small>{who ? 'Where you are relationship manager' : 'Whole church'}</small></h3>
    {hs.length ? <><div className="list">{hs.slice(0, 30).map(x => <HHItem key={x.h.id} h={x.h}
      extra={who ? null : <span className="sub">{x.h.rm_id ? 'RM: ' + nameOf(d.team, x.h.rm_id) : <em className="warn">No relationship manager</em>}</span>} />)}</div>
      {hs.length > 30 && <p className="more">{hs.length - 30} more in Households.</p>}</> : <p className="empty">Nothing waiting.</p>}
    {wins.length > 0 && <><h3 className="sec">Landed in the last two weeks</h3><div className="list">{wins.slice(0, 12).map(({ h, m, s }) =>
      <button key={s.id} className="item" onClick={() => open(h.id)}><span className="nm">{fullName(m)}</span>
        <span className="sub">{nameOf(d.types, s.type_id)} · {fmtD(reached(s, 'done'))}</span></button>)}</div></>}
  </>;
}
