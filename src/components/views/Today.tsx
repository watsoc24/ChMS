'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ok, useStore } from '../Store';
import { HHItem, StepItem } from '../Items';
import { Options, teamOpts, useSheet } from '../ui';
import { addDays, allSteps, fullName, live, nameOf, owner, people, plural, reached, stOf, today, touchState, fmtD } from '@/lib/model';

export default function Today() {
  const { d, viewer: me, setViewer, setF } = useStore();
  const [spot, setSpot] = useState(false);
  const router = useRouter();
  const { open } = useSheet();
  if (!d) return <p className="empty">Opening the register…</p>;
  const bar = (
    <div className="bar">
      <label className="fld"><span>Show the follow-up list for</span>
        <select value={me} onChange={e => setViewer(e.target.value)}><Options list={teamOpts(d.team, me, d.team)} blank="Everyone on the team" /></select></label>
      <button className="btn sun" onClick={() => setSpot(true)}>Log interest</button>
    </div>
  );
  if (!d.list.length && !spot) return <>{bar}
    <div className="cta"><div><h2 className="hl" style={{ margin: '0 0 6px' }}>Start by bringing in your people.</h2>
      <p className="sub" style={{ margin: 0 }}>Households arrive with the Fellowship One import (coming in a later step), or add one from Households. After that, this page is each person&apos;s follow-up list.</p></div>
      <button className="btn sun" onClick={() => router.push('/households')}>Go to Households</button></div></>;

  const t = today(), wk = addDays(t, 7), ord = { due: 0, stale: 1, never: 2, ok: 3 };
  const due = allSteps(d).filter(x => live(x.s) && (!me || owner(x.m, x.s) === me) && x.s.due_on && x.s.due_on <= wk)
    .sort((a, b) => a.s.due_on!.localeCompare(b.s.due_on!));
  const hs = d.list.filter(h => !me || h.rm_id === me).map(h => ({ h, s: touchState(h) })).filter(x => x.s !== 'ok')
    .sort((a, b) => ord[a.s] - ord[b.s] || String(a.h.next_touch_on || a.h.last_touch_on || '').localeCompare(String(b.h.next_touch_on || b.h.last_touch_on || '')));
  const t14 = addDays(t, -14);
  const wins = allSteps(d).filter(x => x.s.status === 'done' && reached(x.s, 'done') >= t14 && (!me || owner(x.m, x.s) === me));
  const who = me ? (nameOf(d.team, me).split(' ')[0] || 'Team') : 'Team';
  const head = due.length || hs.length
    ? `${who}, ${due.length ? plural(due.length, 'next-step follow-up') + ' this week' : 'no next-step follow-ups this week'}${hs.length ? ` and ${plural(hs.length, 'household')} to touch` : ''}.`
    : `${who}, everyone in your care is up to date.`;
  const noOwn = allSteps(d).filter(x => live(x.s) && !owner(x.m, x.s)).length, noRM = d.list.filter(h => !h.rm_id).length;
  const go = (k: 'ow' | 'rm', path: string) => { setF({ [k]: 'none' }); router.push(path); };

  return <>
    {bar}
    {spot && <SpotForm onDone={() => setSpot(false)} />}
    <h2 className="hl">{head}</h2>
    {!me && (noOwn > 0 || noRM > 0) && <div className="row" style={{ marginBottom: 6 }}>
      {noOwn > 0 && <button className="btn" onClick={() => go('ow', '/steps')}>{plural(noOwn, 'next step')} with no owner</button>}
      {noRM > 0 && <button className="btn" onClick={() => go('rm', '/households')}>{plural(noRM, 'household')} without a relationship manager</button>}
    </div>}
    <h3 className="sec">Next-step follow-ups <small>{me ? 'Steps you own, due this week' : 'Whole church, due this week'}</small></h3>
    {due.length ? <><div className="list">{due.slice(0, 40).map(x => <StepItem key={x.s.id} x={x} showOwner={!me} />)}</div>
      {due.length > 40 && <p className="more">{due.length - 40} more on the Next steps board.</p>}</>
      : <p className="empty">No follow-ups due. When someone shows interest, use Log interest.</p>}
    <h3 className="sec">Households to touch <small>{me ? 'Where you are relationship manager' : 'Whole church'}</small></h3>
    {hs.length ? <><div className="list">{hs.slice(0, 30).map(x => <HHItem key={x.h.id} h={x.h}
      extra={me ? null : <span className="sub">{x.h.rm_id ? 'RM: ' + nameOf(d.team, x.h.rm_id) : <em className="warn">No relationship manager</em>}</span>} />)}</div>
      {hs.length > 30 && <p className="more">{hs.length - 30} more in Households.</p>}</> : <p className="empty">Nothing waiting.</p>}
    {wins.length > 0 && <><h3 className="sec">Landed in the last two weeks</h3><div className="list">{wins.slice(0, 12).map(({ h, m, s }) =>
      <button key={s.id} className="item" onClick={() => open(h.id)}><span className="nm">{fullName(m)}</span>
        <span className="sub">{nameOf(d.types, s.type_id)} · {fmtD(reached(s, 'done'))}</span></button>)}</div></>}
  </>;
}

function SpotForm({ onDone }: { onDone: () => void }) {
  const { d, run, viewer, setNote } = useStore();
  const [busy, setBusy] = useState(false);
  if (!d) return null;
  const pmap = new Map(people(d).map(({ h, m }) => [fullName(m) + ' · ' + (h.name || ''), { h, m }]));
  async function submit(F: FormData) {
    const who = String(F.get('who') || '').trim(); if (!who) return;
    const type_id = String(F.get('cat') || ''); if (!type_id) return;
    const ask = String(F.get('ask') || '').trim(), src = String(F.get('src') || '') || null, own = String(F.get('owner') || '') || null;
    const found = pmap.get(who);
    setBusy(true);
    let label = '';
    const good = await run(async sb => {
      let pid = found?.m.id, hasPrimary = !!found?.m.steps.some(x => live(x) && x.is_primary);
      if (!found) {
        const parts = who.split(' · ')[0].trim().split(/\s+/), last = parts.length > 1 ? parts.pop()! : '', first = parts.join(' ');
        const rm = d!.team.some(t => t.id === viewer && t.is_rm) ? viewer : null;
        const { data: h } = await ok(sb.from('households').insert({ name: last ? `${last}, ${first}` : first, rm_id: rm }).select('id').single());
        const { data: p } = await ok(sb.from('people').insert({ household_id: (h as { id: string }).id, first_name: first, last_name: last, role: 'Head' }).select('id').single());
        pid = (p as { id: string }).id; hasPrimary = false; label = fullName({ first_name: first, last_name: last });
      } else label = fullName(found.m);
      const { data: s } = await ok(sb.from('next_steps').insert({
        person_id: pid, type_id, source_id: src, owner_id: own, ask, status: 'engage', due_on: addDays(today(), 3), is_primary: !hasPrimary,
      }).select('id').single());
      if (ask) await ok(sb.from('next_steps').update({ status: 'set', due_on: addDays(today(), 7) }).eq('id', (s as { id: string }).id));
    });
    setBusy(false);
    if (good) {
      onDone();
      setNote(`${label}: ${nameOf(d!.types, type_id)} logged as ${stOf(ask ? 'set' : 'engage').name}.${found ? '' : ' A new household was created for them; open it to add details.'}`);
    }
  }
  return (
    <form className="panel spotf" action={submit}>
      <h3>Log interest</h3>
      <p>Someone showed interest. Name them, the one next step that fits, and who will make the ask. No ask yet? It goes in as Engage with a 3-day follow-up.</p>
      <div className="grid2">
        <label className="fld wide"><span>Who (start typing, or enter a new name)</span><input name="who" list="ppl" autoComplete="off" required autoFocus /></label>
        <datalist id="ppl">{[...pmap.keys()].map(k => <option key={k} value={k} />)}</datalist>
        <label className="fld"><span>Next step</span><select name="cat" required><Options list={d.types.map(c => [c.id, c.name])} /></select></label>
        <label className="fld"><span>Sparked by</span><select name="src"><Options list={d.sources.map(c => [c.id, c.name])} blank="Not sure" /></select></label>
        <label className="fld"><span>Owner, who will make the ask</span><select name="owner" defaultValue={viewer}><Options list={teamOpts(d.team, viewer, d.team)} blank="Their shepherd" /></select></label>
        <label className="fld"><span>The specific ask, if made already</span><input name="ask" placeholder="e.g. Coffee with Pastor Dan Tuesday" /></label>
      </div>
      <p className="row"><button className="btn pri" disabled={busy}>{busy ? 'Saving…' : 'Log interest'}</button>
        <button className="btn" type="button" onClick={onDone}>Cancel</button></p>
    </form>
  );
}
