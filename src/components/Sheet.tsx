'use client';
import { useEffect } from 'react';
import { ok, patchRow, useStore } from './Store';
import { DateIn, Options, Sel, TextArea, TextIn, sheetGone, teamOpts, useAsk, useSheet } from './ui';
import {
  ALLST, ROLES, SVCS, TLBL, TOUCH, addDays, age, catColor, dueFor, fmtD, fullName, live, nameOf, stOf, today, touchState,
  type Household, type HouseholdRow, type Person, type PersonRow, type Status, type Step, type StepRow,
} from '@/lib/model';

export default function Sheet() {
  const { d } = useStore();
  const { id, close } = useSheet();
  const h = id && d ? d.hh.get(id) : undefined;
  useEffect(() => {
    if (!h) { sheetGone(); return; }
    document.body.classList.add('lock');
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.cbox')) close(); };
    addEventListener('keydown', k);
    return () => { document.body.classList.remove('lock'); removeEventListener('keydown', k); };
  }, [h, close]);
  if (!h) return null;
  return (
    <div id="drawer" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <HouseholdSheet key={h.id} h={h} close={close} />
    </div>
  );
}

function HouseholdSheet({ h, close }: { h: Household; close: () => void }) {
  const { d, run, me, viewer } = useStore();
  const ask = useAsk();
  if (!d) return null;
  const team = d.team, rms = team.filter(t => t.is_rm), sheps = team.filter(t => t.is_shepherd);
  const s = touchState(h);

  const updHH = (f: Partial<HouseholdRow>) =>
    run(sb => ok(sb.from('households').update(f).eq('id', h.id)), { optimistic: patchRow('households', x => x.id === h.id, f) });
  const updP = (m: Person, f: Partial<PersonRow>) =>
    run(sb => ok(sb.from('people').update(f).eq('id', m.id)), { optimistic: patchRow('people', x => x.id === m.id, f) });
  const updS = (x: Step, f: Partial<StepRow>) =>
    run(sb => ok(sb.from('next_steps').update(f).eq('id', x.id)), { optimistic: patchRow('steps', y => y.id === x.id, f) });
  const setStatus = (x: Step, st: Status) => { if (st !== x.status) updS(x, { status: st, due_on: dueFor(st) }); };

  const step = (m: Person, x: Step) => (
    <div key={x.id} className={'stp' + (live(x) ? '' : ' closed')}>
      <div className="mch">
        <i className="dot" style={{ background: catColor(d.types, x.type_id) }} />
        <b>{nameOf(d.types, x.type_id, 'Other next step')}</b>
        <span className={'chip s-' + x.status}>{stOf(x.status).name}</span>
        <button className={'pri-t' + (x.is_primary ? ' on' : '')} aria-pressed={x.is_primary}
          onClick={() => run(sb => ok(sb.rpc('set_primary_step', { step_id: x.id, make_primary: !x.is_primary })), {
            optimistic: r => ({ ...r, steps: r.steps.map(y => y.person_id === m.id ? { ...y, is_primary: y.id === x.id ? !x.is_primary : false } : y) }),
          })}>★ {x.is_primary ? 'Primary' : 'Make primary'}</button>
      </div>
      <div className="grid2">
        <Sel label="Where they are" value={x.status} list={ALLST.map(q => [q.id, q.name + ' · ' + q.sub])} onSave={v => setStatus(x, v as Status)} />
        <Sel label="Owner" value={x.owner_id} list={teamOpts(team, x.owner_id, team)}
          blank={m.shepherd_id ? `Their shepherd (${nameOf(team, m.shepherd_id)})` : 'No owner yet'} onSave={v => updS(x, { owner_id: v || null })} />
        <TextIn label="The specific ask" value={x.ask} onSave={v => updS(x, { ask: v })} />
        <Sel label="Sparked by" value={x.source_id} list={d.sources.map(c => [c.id, c.name])} blank="Not recorded" onSave={v => updS(x, { source_id: v || null })} />
        {live(x) && <DateIn key={x.status} cls="wide" label={(stOf(x.status).todo || 'Follow up') + ' by'} value={x.due_on} onSave={v => updS(x, { due_on: v })} />}
      </div>
      <p className="hist">{x.log.map(e => stOf(e.st).name + ' ' + fmtD(e.d)).join(' → ')}</p>
      <button className="lnk" onClick={() => ask(`Remove the ${nameOf(d.types, x.type_id)} next step for ${fullName(m)}? If they simply didn't take it, set it to Lost instead so it counts.`,
        () => run(sb => ok(sb.from('next_steps').delete().eq('id', x.id))), 'Remove')}>Remove this next step</button>
    </div>
  );

  const member = (m: Person) => {
    const a = age(m.birth_date);
    const steps = [...m.steps].sort((p, q) => (+live(q) - +live(p)) || (+q.is_primary - +p.is_primary));
    const addStep = (form: HTMLFormElement) => {
      const type_id = (form.elements.namedItem('type') as HTMLSelectElement).value;
      if (!type_id) return;
      const mine = viewer || me.teamId;
      run(sb => ok(sb.from('next_steps').insert({
        person_id: m.id, type_id, status: 'engage', due_on: addDays(today(), 3),
        owner_id: m.shepherd_id ? null : (mine || null),
        is_primary: !m.steps.some(y => live(y) && y.is_primary),
      })));
    };
    return (
      <div key={m.id} className="mc">
        <div className="mch"><b className="mname">{fullName(m)}</b>
          <span className="sub">{m.role}{a != null ? ' · ' + a : ''}{m.member_status ? ' · ' + m.member_status : ''}</span></div>
        <div className="grid2">
          <Sel label="Shepherd" value={m.shepherd_id} list={teamOpts(sheps, m.shepherd_id, team)} blank="No shepherd yet" onSave={v => updP(m, { shepherd_id: v || null })} />
        </div>
        <h5>Next steps</h5>
        {steps.length ? steps.map(x => step(m, x)) : <p className="sub">No next steps yet.</p>}
        <form className="row addstep" onSubmit={e => { e.preventDefault(); addStep(e.currentTarget); }}>
          <select name="type" aria-label="Next step to add" style={{ flex: '1 1 220px', width: 'auto' }}><Options list={d.types.map(c => [c.id, c.name])} /></select>
          <button className="btn">Add next step</button>
        </form>
        <details><summary className="sub">Contact and details</summary>
          <div className="grid2" style={{ marginTop: 8 }}>
            <TextIn label="First name" value={m.first_name} onSave={v => updP(m, { first_name: v })} />
            <TextIn label="Last name" value={m.last_name} onSave={v => updP(m, { last_name: v })} />
            <Sel label="Role" value={m.role} list={ROLES.map(r => [r, r])} onSave={v => updP(m, { role: v })} />
            <DateIn label="Birth date" value={m.birth_date} onSave={v => updP(m, { birth_date: v })} />
            <TextIn label="Email" type="email" value={m.email} onSave={v => updP(m, { email: v })} />
            <TextIn label="Phone" type="tel" value={m.phone} onSave={v => updP(m, { phone: v })} />
          </div>
        </details>
        <div style={{ marginTop: 10 }}>
          <TextArea label="Shepherd notes (staff only)" value={m.note}
            onSave={v => run(sb => ok(sb.from('shepherd_notes').upsert({ person_id: m.id, body: v })))} />
        </div>
        <button className="lnk" onClick={() => ask(`Remove ${fullName(m)} from this household? Their next steps and notes go with them.`,
          () => run(sb => ok(sb.from('people').delete().eq('id', m.id))), 'Remove')}>Remove from household</button>
      </div>
    );
  };

  const logTouch = (form: HTMLFormElement) => {
    const F = new FormData(form), t = today(), nx = String(F.get('nx') || '');
    const next = nx ? addDays(t, +nx) : (h.next_touch_on && h.next_touch_on <= t ? null : h.next_touch_on);
    run(async sb => {
      await ok(sb.from('touches').insert({
        household_id: h.id, kind: F.get('type'), person_id: F.get('who') || null, by_id: F.get('by') || null,
        note: String(F.get('note') || '').trim(), touched_on: t,
      }));
      await ok(sb.from('households').update({ next_touch_on: next }).eq('id', h.id));
    }).then(good => { if (good) form.reset(); });
  };

  return (
    <div className="sheet" id="sheet" role="dialog" aria-modal="true" aria-label="Household">
      <div className="shead">
        <TextIn className="ttl" aria="Household name" value={h.name} onSave={v => updHH({ name: v })} />
        <button className="btn" style={{ flex: 'none' }} onClick={() => dispatchEvent(new Event('ns-feedback'))}>Feedback</button>
        <button className="x" onClick={close} aria-label="Close">×</button>
      </div>
      <p className="sub"><span className={'chip ' + s}>{TLBL[s]}</span>{h.last_touch_on ? ' Last touch ' + fmtD(h.last_touch_on) : ''}
        {h.f1_household_id ? ' · F1 household ' + h.f1_household_id : ''}{h.is_sample ? ' · Sample data' : ''}</p>
      <div className="grid2">
        <Sel label="Relationship manager" value={h.rm_id} list={teamOpts(rms, h.rm_id, team)} blank="Unassigned" onSave={v => updHH({ rm_id: v || null })} />
        <Sel label="Usual service" value={h.service} list={SVCS.map(x => [x, x])} blank="Not set" onSave={v => updHH({ service: v })} />
        <TextIn label="Household phone" type="tel" value={h.phone} onSave={v => updHH({ phone: v })} />
        <TextIn label="Household email" type="email" value={h.email} onSave={v => updHH({ email: v })} />
        <TextIn label="Address" cls="wide" value={h.address} onSave={v => updHH({ address: v })} />
      </div>

      <h4>People ({h.members.length})</h4>
      {h.members.length ? h.members.map(member) : <p className="sub">No one in this household yet.</p>}
      <button className="btn" onClick={() => run(sb => ok(sb.from('people').insert({ household_id: h.id, last_name: h.members[0]?.last_name || '', role: 'Adult' })))}>Add a person</button>

      <h4>Next household touch</h4>
      <div className="grid2" key={h.next_touch_on || 'none'}>
        <DateIn label="Date" value={h.next_touch_on} onSave={v => updHH({ next_touch_on: v })} />
        <TextIn label="Plan" value={h.next_touch_plan} onSave={v => updHH({ next_touch_plan: v })} />
      </div>

      <h4>Log a touch</h4>
      <form className="logf" onSubmit={e => { e.preventDefault(); logTouch(e.currentTarget); }}>
        <div className="grid2">
          <label className="fld"><span>Type</span><select name="type" defaultValue="Call"><Options list={TOUCH.map(x => [x, x])} /></select></label>
          <label className="fld"><span>With</span><select name="who"><Options list={h.members.map(m => [m.id, fullName(m)])} blank="Whole household" /></select></label>
          <label className="fld"><span>By</span><select name="by" defaultValue={viewer || me.teamId || h.rm_id || ''}><Options list={teamOpts(team, null, team)} blank="Not recorded" /></select></label>
          <label className="fld"><span>Next touch</span><select name="nx" defaultValue="30"><Options list={[['7', 'In a week'], ['14', 'In two weeks'], ['30', 'In a month'], ['90', 'In three months']]} blank="Leave as is" /></select></label>
          <label className="fld wide"><span>What happened, prayer needs, follow-ups</span><textarea name="note" /></label>
        </div>
        <p><button className="btn pri">Log touch</button></p>
      </form>

      <h4>Touch history</h4>
      {h.touches.length ? <ul className="log">{h.touches.map(l => {
        const w = h.members.find(m => m.id === l.person_id);
        return <li key={l.id}><b>{l.kind}</b> · {fmtD(l.touched_on)}{l.by_id ? ' · ' + nameOf(team, l.by_id) : ''}{w ? ' · with ' + fullName(w) : ''}
          {l.note && <p>{l.note}</p>}
          <button aria-label="Delete entry" onClick={() => ask('Delete this touch from the history?', () => run(sb => ok(sb.from('touches').delete().eq('id', l.id))))}>×</button></li>;
      })}</ul> : <p className="sub">No touches logged yet.</p>}

      <p style={{ marginTop: 28 }}><button className="lnk" onClick={() => ask(`Delete ${h.name || 'this household'} and everyone in it? This can't be undone.`,
        () => { close(); run(sb => ok(sb.from('households').delete().eq('id', h.id))); })}>Delete this household</button></p>
    </div>
  );
}
