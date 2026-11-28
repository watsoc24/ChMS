'use client';
import { useState } from 'react';
import { ok, patchRow, useStore } from '../Store';
import { Options, TextIn, useAsk } from '../ui';
import { DELETE_PHRASE, allSteps, catColor, type ListItem, type Raw, type Settings } from '@/lib/model';
import Import from '../Import';

export default function Admin() {
  const { d, me, run, setNote } = useStore();
  const ask = useAsk();
  const [phrase, setPhrase] = useState('');
  const [wiping, setWiping] = useState(false);
  const [testing, setTesting] = useState(false);
  if (!d) return <p className="empty">Opening the register…</p>;
  if (me.role !== 'admin') return <p className="empty">Admin only.</p>;
  const settings = d.settings[0];
  const samples = d.list.filter(h => h.is_sample).length;
  const saveSettings = (f: Partial<Settings>) => run(sb => ok(sb.from('app_settings').update({ ...f, updated_at: new Date().toISOString() }).eq('id', true)),
    { optimistic: r => ({ ...r, settings: r.settings.map(x => ({ ...x, ...f })) }) });
  async function sendTest() {
    setTesting(true);
    try {
      const res = await fetch('/api/digest/test', { method: 'POST' });
      setNote(res.ok ? 'Sent. Check your inbox.' : 'Not sent: ' + (await res.text()));
    } catch { setNote('Not sent: network problem.'); }
    setTesting(false);
  }
  const X = allSteps(d);

  const addStaff = (F: FormData) => {
    const email = String(F.get('email') || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setNote('Enter a full email address.'); return; }
    run(sb => ok(sb.from('allowed_staff').insert({ email, role: F.get('role'), team_id: F.get('team') || null })));
  };
  const addTeam = (F: FormData) => {
    const name = String(F.get('name') || '').trim(); if (!name) return;
    run(sb => ok(sb.from('team').insert({ name, is_rm: F.get('rm') === 'on', is_shepherd: F.get('shep') === 'on' })));
  };
  const wipe = async () => {
    setWiping(true);
    let res: { households: number; people: number } | null = null;
    const good = await run(async sb => { const r = await ok(sb.rpc('delete_all_pilot_data', { confirmation: phrase })); res = r.data; });
    setWiping(false);
    if (good && res) { setPhrase(''); const r = res as { households: number; people: number }; setNote(`Deleted ${r.households} households and ${r.people} people, with all their next steps, history, notes and touches.`); }
  };

  return <>
    <section className="panel">
      <h3>Pilot settings</h3>
      <div className="grid2">
        <label className="fld"><span>Pilot start date (the Insights scorecard counts from here)</span>
          <input type="date" defaultValue={settings?.pilot_start || ''} key={settings?.pilot_start}
            onChange={e => e.target.value && saveSettings({ pilot_start: e.target.value })} /></label>
        <div className="fld"><span>Monday 7 a.m. email (Central) to each staff member</span>
          <label className="tog"><input type="checkbox" checked={!!settings?.weekly_email} onChange={e => saveSettings({ weekly_email: e.target.checked })} /> {settings?.weekly_email ? 'On' : 'Off'}</label></div>
      </div>
      <p className="row" style={{ marginTop: 8 }}>
        <button className="btn" disabled={testing} onClick={sendTest}>{testing ? 'Sending…' : 'Email me my weekly list now'}</button>
        <span className="sub">Sends only to you, so you can check it.</span></p>
    </section>

    <section className="panel">
      <h3>Staff access</h3>
      <p>Only these emails can sign in. Admins also see this page, the feedback inbox, export and delete. Link each login to their name on the team so &quot;my follow-ups&quot; opens to them.</p>
      {d.staff.map(s => <div key={s.email} className="srow2 tbl-in">
        <span style={{ overflowWrap: 'anywhere' }}>{s.email}{s.email === me.email ? ' (you)' : ''}</span>
        <select aria-label="Role" value={s.role} disabled={s.email === me.email}
          onChange={e => run(sb => ok(sb.from('allowed_staff').update({ role: e.target.value }).eq('email', s.email)), { optimistic: patchRow('staff', x => x.email === s.email, { role: e.target.value as 'admin' | 'staff' }) })}>
          <option value="staff">Staff</option><option value="admin">Admin</option></select>
        <select aria-label="Team member" value={s.team_id || ''}
          onChange={e => run(sb => ok(sb.from('allowed_staff').update({ team_id: e.target.value || null }).eq('email', s.email)))}>
          <Options list={d.team.filter(t => t.id === s.team_id || !d.staff.some(o => o.team_id === t.id)).map(t => [t.id, t.name])} blank="Not linked to a team member" /></select>
        <button className="sq" aria-label={'Remove ' + s.email} disabled={s.email === me.email}
          onClick={() => ask(`Remove ${s.email}? They will be signed out of all data immediately.`, () => run(sb => ok(sb.from('allowed_staff').delete().eq('email', s.email))), 'Remove')}>×</button>
      </div>)}
      <form className="srow2 tbl-in" style={{ marginTop: 8 }} action={addStaff}>
        <input name="email" type="email" placeholder="name@church.org" aria-label="New staff email" required />
        <select name="role" defaultValue="staff" aria-label="Role"><option value="staff">Staff</option><option value="admin">Admin</option></select>
        <select name="team" aria-label="Team member"><Options list={d.team.filter(t => !d.staff.some(o => o.team_id === t.id)).map(t => [t.id, t.name])} blank="Not linked" /></select>
        <button className="btn pri" style={{ minWidth: 44, padding: '9px 10px' }}>Add</button>
      </form>
    </section>

    <section className="panel">
      <h3>Team</h3>
      <p>Relationship managers own households, the way account owners do in a sales system. Shepherds walk with individuals. Either one can own a next step.</p>
      {d.team.map(t => <div key={t.id} className="trow">
        <TextIn aria="Name" value={t.name} onSave={v => v && run(sb => ok(sb.from('team').update({ name: v }).eq('id', t.id)))} />
        <label className="tog"><input type="checkbox" checked={t.is_rm} onChange={e => run(sb => ok(sb.from('team').update({ is_rm: e.target.checked }).eq('id', t.id)), { optimistic: patchRow('team', x => x.id === t.id, { is_rm: e.target.checked }) })} /> RM</label>
        <label className="tog"><input type="checkbox" checked={t.is_shepherd} onChange={e => run(sb => ok(sb.from('team').update({ is_shepherd: e.target.checked }).eq('id', t.id)), { optimistic: patchRow('team', x => x.id === t.id, { is_shepherd: e.target.checked }) })} /> Shepherd</label>
        <button className="sq" aria-label={'Remove ' + t.name} onClick={() => ask(`Remove ${t.name} from the team? Households, people and next steps assigned to them become unassigned.`,
          () => run(sb => ok(sb.from('team').delete().eq('id', t.id))), 'Remove')}>×</button>
      </div>)}
      <form className="trow" style={{ border: 0 }} action={addTeam}>
        <input name="name" placeholder="Add a name" aria-label="New team member name" required />
        <label className="tog"><input type="checkbox" name="rm" defaultChecked /> RM</label>
        <label className="tog"><input type="checkbox" name="shep" defaultChecked /> Shepherd</label>
        <button className="btn pri">Add</button>
      </form>
    </section>

    <ListEditor table="next_step_types" rawKey="types" title="Next steps" items={d.types} color
      blurb={'The next steps you invite people into. A person can have several at once; mark one as primary, and the most proportionate one becomes the "one cast ahead".'}
      inUse={id => X.some(x => x.s.type_id === id)} />
    <ListEditor table="sources" rawKey="sources" title="Sources and teaching series" items={d.sources}
      blurb="Where interest was sparked. Preloaded with the 2027 Exploring and Equipping teaching anchors so each series can be measured by the movement it creates."
      inUse={id => X.some(x => x.s.source_id === id)} />

    <section className="panel">
      <h3>Pilot feedback ({d.feedback.length})</h3>
      <p>Notes staff sent with the Feedback button, newest first, with the screen they were on.</p>
      {d.feedback.length ? [...d.feedback].reverse().map(f => <div key={f.id} className="fbrow">
        <span className="sub">{new Date(f.created_at).toLocaleString()} · {f.created_by} · {f.screen}</span>
        <p>{f.note}</p>
        <button className="lnk" onClick={() => ask('Delete this feedback note?', () => run(sb => ok(sb.from('feedback').delete().eq('id', f.id))))}>Delete</button>
      </div>) : <p className="sub">No feedback yet.</p>}
    </section>

    <section className="panel">
      <h3>Import from Fellowship One</h3>
      <p>Export people from Fellowship One as a CSV, one row per person, and choose it here. People are grouped into households by Household ID. Re-importing matches on the F1 IDs and updates contact details only. It never changes relationship managers, shepherds, next steps, notes or touches.</p>
      <Import />
      {samples > 0 && <p style={{ marginTop: 14 }}><button className="btn" onClick={() => ask(`Remove the ${samples} fake sample households and everything attached to them? Imported households are not affected.`,
        () => run(async sb => { const r = await ok(sb.rpc('delete_sample_data')); setNote(`Removed ${r.data} sample households.`); }), 'Remove sample data')}>Remove sample data ({samples} households)</button></p>}
    </section>

    <section className="panel">
      <h3>Export all data (CSV)</h3>
      <p>Downloads a .zip with one CSV per table (households, people, next steps, status history, touches, shepherd notes, team, lists, feedback) plus a readable next-steps sheet. On iPhone it saves to the Files app. It includes shepherd notes, so keep it private.</p>
      <a className="btn pri" href="/api/export" download>Export all data (CSV)</a>
    </section>

    <section className="panel dz">
      <h3>Delete all pilot data</h3>
      <p>Permanently deletes every household, person, next step, status history entry, touch and shepherd note. Staff access, the team, your lists and feedback stay. Export first if you want a copy. This cannot be undone.</p>
      <label className="fld"><span>Type <b>{DELETE_PHRASE}</b> to confirm</span>
        <input value={phrase} onChange={e => setPhrase(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
      <p><button className="btn danger" disabled={phrase !== DELETE_PHRASE || wiping} onClick={wipe}>{wiping ? 'Deleting…' : 'Delete all pilot data'}</button></p>
    </section>
  </>;
}

function ListEditor({ table, rawKey, title, blurb, items, inUse, color }: {
  table: string; rawKey: 'types' | 'sources'; title: string; blurb: string; items: ListItem[]; inUse: (id: string) => boolean; color?: boolean;
}) {
  const { run } = useStore();
  const swap = (i: number, j: number) => {
    const a = items[i], b = items[j]; if (!a || !b) return;
    const sa = a.sort_order === b.sort_order ? j : b.sort_order, sb_ = a.sort_order === b.sort_order ? i : a.sort_order;
    run(async sb => {
      await ok(sb.from(table).update({ sort_order: sa }).eq('id', a.id));
      await ok(sb.from(table).update({ sort_order: sb_ }).eq('id', b.id));
    }, { optimistic: (r: Raw) => ({ ...r, [rawKey]: r[rawKey].map(x => x.id === a.id ? { ...x, sort_order: sa } : x.id === b.id ? { ...x, sort_order: sb_ } : x).sort((p, q) => p.sort_order - q.sort_order) }) });
  };
  return <section className="panel"><h3>{title}</h3><p>{blurb}</p>
    {items.map((c, i) => <div key={c.id} className="srow">
      {color ? <i className="dot" style={{ background: catColor(items, c.id) }} /> : <span />}
      <TextIn aria="Name" value={c.name} onSave={v => v && run(sb => ok(sb.from(table).update({ name: v }).eq('id', c.id)))} />
      <button className="sq" onClick={() => swap(i, i - 1)} disabled={!i} aria-label="Move up">↑</button>
      <button className="sq" onClick={() => swap(i, i + 1)} disabled={i >= items.length - 1} aria-label="Move down">↓</button>
      <button className="sq" disabled={inUse(c.id)} title={inUse(c.id) ? 'In use' : undefined} aria-label={'Remove ' + c.name}
        onClick={() => run(sb => ok(sb.from(table).delete().eq('id', c.id)))}>×</button>
    </div>)}
    <form className="row" style={{ marginTop: 8 }} action={F => { const name = String(F.get('name') || '').trim(); if (name) run(sb => ok(sb.from(table).insert({ name, sort_order: Math.max(0, ...items.map(x => x.sort_order)) + 1 }))); }}>
      <input name="name" placeholder="Add one" style={{ flex: '1 1 200px', width: 'auto' }} aria-label={'New ' + title} required />
      <button className="btn">Add</button>
    </form>
  </section>;
}

