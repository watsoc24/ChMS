'use client';
import { useState } from 'react';
import { ok, useStore } from '../Store';
import { HHItem, Search } from '../Items';
import { Options, useSheet } from '../ui';
import { SVCS, TLBL, live, matchH, nameOf, plural, touchState } from '@/lib/model';

export default function Households() {
  const { d, f, setF, run, me } = useStore();
  const { open } = useSheet();
  const [lim, setLim] = useState(60);
  if (!d) return <p className="empty">Opening the register…</p>;
  const rms = d.team.filter(t => t.is_rm), q = f.q.toLowerCase();
  const add = async () => {
    let id = '';
    const good = await run(async sb => {
      const { data } = await ok(sb.from('households').insert({ name: 'New household', rm_id: rms.some(t => t.id === me.teamId) ? me.teamId : null }).select('id').single());
      id = (data as { id: string }).id;
    });
    if (good && id) open(id);
  };
  const hs = d.list.filter(h => matchH(h, q) && (f.rm === 'none' ? !h.rm_id : !f.rm || h.rm_id === f.rm) && (!f.tf || touchState(h) === f.tf) && (!f.svc || h.service === f.svc))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const n = hs.reduce((a, h) => a + h.members.length, 0);
  return <>
    <div className="bar">
      <Search />
      <select value={f.rm} onChange={e => setF({ rm: e.target.value })} aria-label="Relationship manager"><Options list={[['none', 'No relationship manager'], ...rms.map(t => [t.id, t.name] as [string, string])]} blank="All relationship managers" /></select>
      <select value={f.tf} onChange={e => setF({ tf: e.target.value })} aria-label="Touch status"><Options list={Object.entries(TLBL)} blank="Any touch status" /></select>
      <select value={f.svc} onChange={e => setF({ svc: e.target.value })} aria-label="Service"><Options list={SVCS.map(s => [s, s])} blank="All services" /></select>
      <button className="btn pri" onClick={add}>Add household</button>
    </div>
    {!d.list.length ? <p className="empty">No households yet. Add one above; the Fellowship One import comes in a later step.</p> : <>
      <p className="sub">{plural(hs.length, 'household')} · {plural(n, 'person')}</p>
      <div className="list">{hs.slice(0, lim).map(h => {
        const op = h.members.flatMap(m => m.steps.filter(live)).length;
        return <HHItem key={h.id} h={h} extra={<span className="sub">{h.rm_id ? 'RM: ' + nameOf(d.team, h.rm_id) : <em className="warn">No relationship manager</em>}{op ? ' · ' + plural(op, 'open next step') : ''}</span>} />;
      })}</div>
      {hs.length > lim && <p style={{ textAlign: 'center' }}><button className="btn" onClick={() => setLim(lim + 60)}>Show more ({hs.length - lim} left)</button></p>}
      {!hs.length && <p className="empty">No households match these filters.</p>}
    </>}
  </>;
}
