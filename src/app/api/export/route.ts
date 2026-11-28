import { strToU8, zipSync } from 'fflate';
import { currentStaff } from '@/lib/supabase/server';
import { nameOf, stOf, toCSV, type ListItem, type Team } from '@/lib/model';

// PILOT SAFEGUARD: admin-only export of every table as CSV, zipped.
export async function GET() {
  const { sb, staff } = await currentStaff();
  if (staff?.role !== 'admin') return new Response('Admin only', { status: 403 });
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (!isAdmin) return new Response('Admin only', { status: 403 });

  const tables = ['households', 'people', 'shepherd_notes', 'next_steps', 'step_events', 'touches', 'team', 'allowed_staff', 'next_step_types', 'sources', 'feedback'];
  const data: Record<string, Record<string, unknown>[]> = {};
  for (const t of tables) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await sb.from(t).select('*').range(from, from + 999);
      if (error) return new Response(`Export failed on ${t}: ${error.message}`, { status: 500 });
      rows.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    data[t] = rows;
  }
  const files: Record<string, Uint8Array> = {};
  const BOM = '﻿'; // so Excel/Numbers read accents correctly
  for (const t of tables) {
    const rows = data[t], cols = rows.length ? Object.keys(rows[0]) : ['(empty)'];
    files[`${t}.csv`] = strToU8(BOM + toCSV([cols, ...rows.map(r => cols.map(c => r[c] ?? ''))]));
  }
  // A readable, spreadsheet-friendly view like the prototype's export.
  const team = data.team as Team[], types = data.next_step_types as ListItem[], srcs = data.sources as ListItem[];
  const hh = new Map(data.households.map(h => [h.id as string, h]));
  const ppl = new Map(data.people.map(p => [p.id as string, p]));
  const events = data.step_events as { next_step_id: string; changed_at: string }[];
  const flat: unknown[][] = [['Household', 'First', 'Last', 'Email', 'Phone', 'Shepherd', 'Relationship manager', 'Next step', 'Primary', 'Status', 'The ask', 'Sparked by', 'Owner', 'Follow-up by', 'Started', 'Last status change']];
  for (const s of data.next_steps) {
    const p = ppl.get(s.person_id as string) || {}, h = hh.get(p.household_id as string) || {};
    const ev = events.filter(e => e.next_step_id === s.id).map(e => e.changed_at).sort();
    flat.push([h.name, p.first_name, p.last_name, p.email, p.phone, nameOf(team, p.shepherd_id as string), nameOf(team, h.rm_id as string),
      nameOf(types, s.type_id as string), s.is_primary ? 'Yes' : '', stOf(s.status as string).name, s.ask, nameOf(srcs, s.source_id as string),
      nameOf(team, (s.owner_id || p.shepherd_id) as string), s.due_on, (ev[0] || '').slice(0, 10), (ev[ev.length - 1] || '').slice(0, 10)]);
  }
  files['next-steps-readable.csv'] = strToU8(BOM + toCSV(flat));
  const day = new Date().toISOString().slice(0, 10);
  return new Response(zipSync(files) as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="next-step-export-${day}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
