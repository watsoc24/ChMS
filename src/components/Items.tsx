'use client';
import { useStore } from './Store';
import { useSheet } from './ui';
import { TLBL, catColor, fmtD, fullName, memberLine, nameOf, owner, stOf, today, touchState, type Household, type PStep } from '@/lib/model';

export function HHItem({ h, extra }: { h: Household; extra?: React.ReactNode }) {
  const { open } = useSheet();
  const s = touchState(h);
  return (
    <button className="item" onClick={() => open(h.id)}>
      <span className="nm">{h.name || 'Unnamed household'}</span>
      <span className="sub">{memberLine(h)}{h.service ? ' · ' + h.service : ''}</span>
      {extra}
      <span className={'chip ' + s}>{TLBL[s]}{s === 'due' && h.next_touch_on ? ' · ' + fmtD(h.next_touch_on) : ''}{h.last_touch_on && s !== 'due' ? ' · last ' + fmtD(h.last_touch_on) : ''}</span>
      {h.next_touch_plan && s === 'due' && <span className="sub">{h.next_touch_plan}</span>}
    </button>
  );
}

export function StepItem({ x: { h, m, s }, showOwner }: { x: PStep; showOwner: boolean }) {
  const { d } = useStore();
  const { open } = useSheet();
  if (!d) return null;
  const od = !!s.due_on && s.due_on < today(), o = owner(m, s);
  return (
    <button className="item" onClick={() => open(h.id)}>
      <span className="nm">{fullName(m)}{s.is_primary && <> <span className="star" title="Primary next step">★</span></>}</span>
      <span className="sub"><i className="dot" style={{ background: catColor(d.types, s.type_id) }} /> {nameOf(d.types, s.type_id, 'Other next step')}{s.source_id ? ' · ' + nameOf(d.sources, s.source_id) : ''}</span>
      {s.ask && <span className="sub">Ask: {s.ask}</span>}
      <span className="nx">{stOf(s.status).todo}{showOwner && <> · {o ? nameOf(d.team, o) : <em className="warn">no owner</em>}</>}</span>
      <span className="row" style={{ gap: 6 }}>
        <span className={'chip s-' + s.status}>{stOf(s.status).name}</span>
        {s.due_on && <span className={'chip ' + (od ? 'stale' : 'due')}>{od ? 'Overdue · ' : ''}{fmtD(s.due_on)}</span>}
      </span>
    </button>
  );
}

/** Shared filter controls (search box debounced into the store). */
export function Search() {
  const { f, setF } = useStore();
  return <input type="search" placeholder="Search names or email" defaultValue={f.q} aria-label="Search"
    onChange={e => { const v = e.target.value; clearTimeout((window as unknown as { _qT: number })._qT);
      (window as unknown as { _qT: number })._qT = window.setTimeout(() => setF({ q: v }), 150); }} />;
}
