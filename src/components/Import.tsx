'use client';
// Admin → Import from Fellowship One. Read the CSV, check the column matches,
// preview, then save in one database call (import_f1).
import { useState } from 'react';
import { ok, useStore } from './Store';
import { Options } from './ui';
import { DEFAULT_SKIP, TARGETS, buildImport, matchColumns, parseCSV, type ColMap, type Target } from '@/lib/f1';
import { SVCS, plural } from '@/lib/model';

type Loaded = { headers: string[]; rows: string[][]; map: ColMap; skip: string; service: string; file: string };

export default function Import() {
  const { d, run, setNote } = useStore();
  const [imp, setImp] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  if (!d) return null;

  const load = (text: string, file: string) => {
    const rows = parseCSV(text);
    if (rows.length < 2) { setNote('That file has no data rows. Export one row per person, header row first.'); return; }
    const headers = rows[0].map(h => h.trim());
    setImp({ headers, rows: rows.slice(1), map: matchColumns(headers), skip: DEFAULT_SKIP, service: '', file });
  };

  if (!imp) return <>
    <label className="fld"><span>Fellowship One CSV file (one row per person)</span>
      <input type="file" accept=".csv,.txt,text/csv" onChange={e => {
        const f = e.target.files?.[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => load(String(r.result), f.name);
        r.onerror = () => setNote('That file could not be read.');
        r.readAsText(f);
      }} /></label>
    <details style={{ marginTop: 10 }}><summary className="sub">Or paste CSV text</summary>
      <textarea value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste the export, header row first" style={{ marginTop: 6 }} />
      <button className="btn" style={{ marginTop: 6 }} onClick={() => paste.trim() && load(paste, 'pasted text')}>Use pasted data</button></details>
  </>;

  const r = buildImport(imp.rows, imp.map, { skip: imp.skip, service: imp.service });
  const have = new Set(d.list.map(h => h.f1_household_id).filter(Boolean));
  const existing = r.households.filter(h => have.has(h.f1_household_id)).length;
  const setMap = (k: Target, v: string) => setImp({ ...imp, map: { ...imp.map, [k]: v === '' ? null : +v } });
  const samples = d.list.filter(h => h.is_sample).length;

  async function save() {
    setBusy(true);
    const tot = { households_new: 0, households_updated: 0, people_new: 0, people_updated: 0 };
    const good = await run(async sb => {
      for (let i = 0; i < r.households.length; i += 200) {
        const { data } = await ok(sb.rpc('import_f1', { payload: { households: r.households.slice(i, i + 200) } }));
        for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += (data as typeof tot)[k];
      }
    });
    setBusy(false);
    if (good) {
      setImp(null);
      setNote(`Imported: ${tot.households_new} new and ${tot.households_updated} updated households; ${tot.people_new} new and ${tot.people_updated} updated people. Assignments, next steps, notes and touches were left as they were.`);
    }
  }

  return <>
    <p className="sub">{plural(imp.rows.length, 'row')} read from {imp.file}. Check each column match below. Anything Fellowship One didn&apos;t export can stay &quot;Not in file&quot;.</p>
    <div className="map">{TARGETS.map(([k, l]) => <label key={k} className="fld"><span>{l}</span>
      <select value={imp.map[k] != null ? String(imp.map[k]) : ''} onChange={e => setMap(k, e.target.value)}>
        <Options list={imp.headers.map((h, i) => [String(i), h || 'Column ' + (i + 1)])} blank="Not in file" /></select></label>)}</div>
    <div className="map">
      <label className="fld"><span>Usual service for new households</span>
        <select value={imp.service} onChange={e => setImp({ ...imp, service: e.target.value })}><Options list={SVCS.map(s => [s, s])} blank="Not set" /></select></label>
      <label className="fld"><span>Skip people whose status contains</span>
        <input value={imp.skip} onChange={e => setImp({ ...imp, skip: e.target.value })} /></label>
    </div>
    {imp.map.hhid == null && <p className="nx">No Household ID column is matched, so people are grouped by last name and street address. Matching Household ID is much more reliable.</p>}
    {imp.map.pid == null && <p className="nx">No Individual ID column is matched. Re-imports will match people by name instead.</p>}
    <h3 className="sec">Preview</h3>
    <p className="impsum"><b>{plural(r.households.length, 'household')}</b>, {plural(r.people, 'person')}: {r.households.length - existing} new, {existing} already here (contact details will be updated).
      {r.skipped ? ` ${plural(r.skipped, 'row')} skipped by status.` : ''}{r.nameless ? ` ${plural(r.nameless, 'row')} skipped with no name.` : ''}</p>
    {samples > 0 && <p className="nx">The {plural(samples, 'sample household')} will stay until you remove them (button below).</p>}
    <div className="scroll"><table><thead><tr><th>Household</th><th>People</th><th>Address</th></tr></thead>
      <tbody>{r.households.slice(0, 8).map(h => <tr key={h.f1_household_id}>
        <td>{h.name}{have.has(h.f1_household_id) ? ' (update)' : ''}</td>
        <td>{h.people.map(p => `${p.first_name} (${p.role})`).join(', ')}</td><td>{h.address}</td></tr>)}</tbody></table></div>
    {r.households.length > 8 && <p className="more">…and {r.households.length - 8} more.</p>}
    <div className="row" style={{ marginTop: 10 }}>
      <button className="btn sun" disabled={busy || !r.households.length} onClick={save}>{busy ? 'Saving…' : `Import ${plural(r.households.length, 'household')}`}</button>
      <button className="btn" onClick={() => setImp(null)}>Cancel</button>
    </div>
  </>;
}
