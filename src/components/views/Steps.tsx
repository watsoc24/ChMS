'use client';
import { useRef, useState } from 'react';
import { ok, patchRow, useStore } from '../Store';
import { Search } from '../Items';
import { Options, useSheet } from '../ui';
import { ALLST, SEQ, allSteps, catColor, dueFor, fiscalQuarter, fmtD, fullName, hit, live, nameOf, owner, plural, reached, sIdx, since, stOf, today, type PStep, type Status } from '@/lib/model';

export default function Steps() {
  const { d, f, setF, run } = useStore();
  const { open } = useSheet();
  const board = useRef<HTMLDivElement>(null);
  const [lim] = useState(60);
  if (!d) return <p className="empty">Opening the register…</p>;
  const q = f.q.toLowerCase(), qs = fiscalQuarter().start;
  const xs = allSteps(d).filter(({ h, m, s }) => (!q || hit(fullName(m) + ' ' + h.name + ' ' + (s.ask || ''), q)) &&
    (!f.cat || s.type_id === f.cat) && (!f.src || s.source_id === f.src) &&
    (f.ow === 'none' ? !owner(m, s) : !f.ow || owner(m, s) === f.ow) && (!f.pri || s.is_primary) &&
    (live(s) || reached(s, s.status) >= qs));
  const cols = [...SEQ, ALLST[4]].map(c => ({ c, list: xs.filter(x => x.s.status === c.id).sort((a, b) => String(a.s.due_on || '9').localeCompare(String(b.s.due_on || '9'))) }));
  const move = ({ s }: PStep, dir: number) => {
    const n = SEQ[Math.max(0, sIdx(s.status)) + dir]; if (!n) return;
    const st = n.id as Status, fields = { status: st, due_on: dueFor(st) };
    run(sb => ok(sb.from('next_steps').update(fields).eq('id', s.id)), { optimistic: patchRow('steps', y => y.id === s.id, fields) });
  };
  const scroll = (dir: number) => board.current?.scrollBy({ left: dir * 292, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const card = (x: PStep) => {
    const { h, m, s } = x, i = sIdx(s.status), dd = since(s), o = owner(m, s), od = !!s.due_on && s.due_on < today() && live(s);
    return <article key={s.id} className="pc">
      <button className="pcb" onClick={() => open(h.id)}>
        <span className="nm">{fullName(m)}{s.is_primary && <> <span className="star">★</span></>}</span>
        <span className="sub"><i className="dot" style={{ background: catColor(d.types, s.type_id) }} /> {nameOf(d.types, s.type_id, 'Other next step')}</span>
        {s.ask && <span className="sub">Ask: {s.ask}</span>}
        <span className="sub">{o ? nameOf(d.team, o) : <em className="warn">No owner</em>}{dd != null ? ' · ' + dd + 'd here' : ''}{s.source_id ? ' · ' + nameOf(d.sources, s.source_id) : ''}</span>
        {live(s) && s.due_on && <span className={'nx' + (od ? ' od' : '')}>{od ? 'Overdue: ' : ''}{stOf(s.status).todo} · {fmtD(s.due_on)}</span>}
      </button>
      {live(s) && <div className="mv">
        <button onClick={() => move(x, 1)} aria-label={`Advance ${fullName(m)} to ${SEQ[i + 1]?.name || ''}`}>›</button>
        <button onClick={() => move(x, -1)} aria-label="Move back" disabled={i <= 0}>‹</button>
      </div>}
    </article>;
  };
  return <>
    <div className="bar">
      <Search />
      <select value={f.cat} onChange={e => setF({ cat: e.target.value })} aria-label="Next step"><Options list={d.types.map(c => [c.id, c.name])} blank="All next steps" /></select>
      <select value={f.ow} onChange={e => setF({ ow: e.target.value })} aria-label="Owner"><Options list={[['none', 'No owner yet'], ...d.team.map(t => [t.id, t.name] as [string, string])]} blank="All owners" /></select>
      <select value={f.src} onChange={e => setF({ src: e.target.value })} aria-label="Sparked by"><Options list={d.sources.map(c => [c.id, c.name])} blank="Any source or series" /></select>
      <label className="tog"><input type="checkbox" checked={f.pri} onChange={e => setF({ pri: e.target.checked })} /> Primary steps only</label>
    </div>
    <div className="seqline">{['Spot', 'Position', 'Cast'].map(x => <span key={x} className="pre-s">{x} <b>→</b></span>)}{SEQ.slice(0, 3).map((x, i) => <span key={x.id}>{x.name}{i < 2 && <b> →</b>}</span>)}</div>
    <div className="boardnav"><span className="sub" style={{ marginRight: 'auto', alignSelf: 'center' }}>{plural(xs.filter(x => live(x.s)).length, 'open next step')} · Landed and Lost show this fiscal quarter</span>
      <button className="sq" onClick={() => scroll(-1)} aria-label="Scroll left">‹</button><button className="sq" onClick={() => scroll(1)} aria-label="Scroll right">›</button></div>
    <div className="board" ref={board} tabIndex={0} aria-label="Next steps by bonefish sequence"
      onKeyDown={e => { if (e.target === board.current && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); scroll(e.key === 'ArrowRight' ? 1 : -1); } }}>
      {cols.map(({ c, list }) => <section key={c.id} className="col">
        <h3><span className={'chip s-' + c.id}>{c.name}</span><span className="sub" style={{ fontWeight: 400 }}>{c.sub}</span><b>{list.length}</b></h3>
        {list.slice(0, lim).map(card)}
        {list.length > lim && <p className="more">{list.length - lim} more. Narrow with search or filters.</p>}
        {!list.length && <p className="none">Nobody here</p>}
      </section>)}
    </div>
  </>;
}
