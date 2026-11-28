'use client';
// "Log interest": built to take well under 30 seconds on a phone.
// Type a few letters → tap the person (or keep the new name) → tap the next step → Log.
import { useMemo, useState } from 'react';
import { ok, useStore } from './Store';
import { Options, teamOpts } from './ui';
import { addDays, catColor, fullName, live, nameOf, people, stOf, today, type Household, type Person } from '@/lib/model';

const lsGet = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export default function LogInterest({ onDone }: { onDone: () => void }) {
  const { d, run, me, setNote } = useStore();
  const [opened] = useState(() => Date.now());
  const [who, setWho] = useState('');
  const [pick, setPick] = useState<{ h: Household; m: Person } | null>(null);
  const [type, setType] = useState('');
  const [src, setSrc] = useState(() => lsGet('ns-last-src'));
  const [ownerTouched, setOwnerTouched] = useState(false);
  const [owner, setOwner] = useState(me.teamId || '');
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => (d ? people(d) : []), [d]);
  if (!d) return null;

  const q = who.trim().toLowerCase();
  const matches = !pick && q.length >= 2
    ? all.filter(({ h, m }) => (fullName(m) + ' ' + h.name).toLowerCase().includes(q)).slice(0, 6) : [];
  const defaultOwner = (m: Person | null) => (m?.shepherd_id ? '' : me.teamId || '');
  const choose = (x: { h: Household; m: Person } | null) => {
    setPick(x);
    if (x) setWho(fullName(x.m));
    if (!ownerTouched) setOwner(defaultOwner(x?.m || null));
  };
  const srcValid = d.sources.some(s => s.id === src) ? src : '';

  async function submit(F: FormData) {
    const name = who.trim();
    if (!name || !type) return;
    const ask = String(F.get('ask') || '').trim();
    const secs = Math.min(3600, Math.round((Date.now() - opened) / 1000));
    setBusy(true);
    let label = name;
    const good = await run(async sb => {
      let pid = pick?.m.id, hasPrimary = !!pick?.m.steps.some(x => live(x) && x.is_primary);
      if (!pick) {
        const parts = name.split(/\s+/), last = parts.length > 1 ? parts.pop()! : '', first = parts.join(' ');
        const rm = d!.team.some(t => t.id === me.teamId && t.is_rm) ? me.teamId : null;
        const { data: h } = await ok(sb.from('households').insert({ name: last ? `${last}, ${first}` : first, rm_id: rm }).select('id').single());
        const { data: p } = await ok(sb.from('people').insert({ household_id: (h as { id: string }).id, first_name: first, last_name: last, role: 'Head' }).select('id').single());
        pid = (p as { id: string }).id; hasPrimary = false;
        label = fullName({ first_name: first, last_name: last });
      }
      const { data: s } = await ok(sb.from('next_steps').insert({
        person_id: pid, type_id: type, source_id: srcValid || null, owner_id: owner || null, ask,
        status: 'engage', due_on: addDays(today(), 3), is_primary: !hasPrimary, log_seconds: secs,
      }).select('id').single());
      // An ask already made starts the step at Set (the history shows Engage → Set).
      if (ask) await ok(sb.from('next_steps').update({ status: 'set', due_on: addDays(today(), 7) }).eq('id', (s as { id: string }).id));
    });
    setBusy(false);
    if (good) {
      lsSet('ns-last-src', srcValid);
      onDone();
      setNote(`${label}: ${nameOf(d!.types, type)} logged as ${stOf(ask ? 'set' : 'engage').name}.${pick ? '' : ' A new household was created; open it to add details.'}`);
    }
  }

  const shep = pick?.m.shepherd_id ? nameOf(d.team, pick.m.shepherd_id) : '';
  return (
    <form className="panel spotf" action={submit}>
      <h3>Log interest</h3>
      <p>Who showed interest, and in which next step? No ask yet? It goes in as Engage with a 3-day follow-up.</p>
      <label className="fld"><span>Who</span>
        <input value={who} autoFocus autoComplete="off" placeholder="Start typing a name" required
          onChange={e => { setWho(e.target.value); if (pick) choose(null); }} /></label>
      {pick && <p className="sub" style={{ margin: '6px 0' }}>✓ {fullName(pick.m)} · {pick.h.name}
        <button type="button" className="lnk" style={{ color: 'var(--mut)', marginLeft: 8, minHeight: 32 }} onClick={() => { choose(null); setWho(''); }}>Change</button></p>}
      {matches.length > 0 && <div className="picks" role="listbox" aria-label="Matching people">
        {matches.map(x => <button type="button" key={x.m.id} className="pick" onClick={() => choose(x)}>
          <b>{fullName(x.m)}</b> <span className="sub">{x.h.name}</span></button>)}
      </div>}
      {!pick && q.length >= 2 && <p className="sub" style={{ margin: '6px 0' }}>{matches.length ? 'Not listed? ' : ''}Keep typing and Log to add <b>{who.trim()}</b> as a new person.</p>}

      <fieldset className="chips"><legend className="sub">Next step</legend>
        {d.types.map(t => <button type="button" key={t.id} aria-pressed={type === t.id} className={'tchip' + (type === t.id ? ' on' : '')} onClick={() => setType(t.id)}>
          <i className="dot" style={{ background: catColor(d.types, t.id) }} /> {t.name}</button>)}
      </fieldset>

      <div className="grid2">
        <label className="fld"><span>Sparked by</span>
          <select value={srcValid} onChange={e => setSrc(e.target.value)}><Options list={d.sources.map(c => [c.id, c.name])} blank="Not sure" /></select></label>
        <label className="fld"><span>Owner, who will make the ask</span>
          <select value={owner} onChange={e => { setOwner(e.target.value); setOwnerTouched(true); }}>
            <Options list={teamOpts(d.team, owner, d.team)} blank={shep ? `Their shepherd (${shep})` : 'No owner yet'} /></select></label>
        <label className="fld wide"><span>The specific ask, if already made (starts at Set)</span>
          <input name="ask" placeholder="e.g. Coffee with Pastor Dan Tuesday" /></label>
      </div>
      <p className="row"><button className="btn pri" disabled={busy || !who.trim() || !type}>{busy ? 'Saving…' : 'Log interest'}</button>
        <button className="btn" type="button" onClick={onDone}>Cancel</button></p>
    </form>
  );
}
