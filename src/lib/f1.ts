// Fellowship One CSV import: parsing, column matching, grouping, preview.
// Ported from the prototype's importer. Pure functions, unit-tested.
import { age, ymd } from './model';

export type Target = 'hhid' | 'pid' | 'pos' | 'first' | 'goes' | 'last' | 'dob' | 'status' | 'email' | 'mobile' | 'phone' | 'addr' | 'city' | 'state' | 'zip' | 'gender';
export const TARGETS: [Target, string, RegExp][] = [
  ['hhid', 'Household ID', /household\s*(id|number|#)|^hh\s*id/i],
  ['pid', 'Individual ID', /^(individual|person|people)\s*(id|number|#)$|^ind\s*id$|^id$/i],
  ['pos', 'Household Position', /position|member\s*type|household\s*role|^role$/i],
  ['first', 'First Name', /^first/i],
  ['goes', 'Goes By', /goes\s*by|nick|preferred\s*name/i],
  ['last', 'Last Name', /^last|surname/i],
  ['dob', 'Birth Date', /birth|^dob$/i],
  ['status', 'Status', /^status$|member(ship)?\s*status/i],
  ['email', 'Email', /e-?mail/i],
  ['mobile', 'Mobile Phone', /mobile|cell/i],
  ['phone', 'Home Phone', /home\s*phone|^phone|household\s*phone/i],
  ['addr', 'Address', /street|^address(\s*(1|line\s*1))?$/i],
  ['city', 'City', /city/i],
  ['state', 'State', /^state|province/i],
  ['zip', 'Zip', /zip|postal/i],
  ['gender', 'Gender', /gender|^sex$/i],
];
export const DEFAULT_SKIP = 'Inactive, Deceased, Moved';

export function parseCSV(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const f0 = t.split(/\r?\n/, 1)[0], dl = f0.split('\t').length > f0.split(',').length ? '\t' : ',';
  const rows: string[][] = []; let row: string[] = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === dl) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

export type ColMap = Partial<Record<Target, number | null>>;
export function matchColumns(headers: string[]): ColMap {
  const map: ColMap = {}, used = new Set<number>();
  for (const [k, , re] of TARGETS) {
    const i = headers.findIndex((h, j) => !used.has(j) && re.test(h.trim()));
    if (i >= 0) { map[k] = i; used.add(i); }
  }
  return map;
}

const z = (n: number) => String(n).padStart(2, '0');
export function normDate(s: string, now = new Date()): string {
  if (!s) return '';
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) { const cy = now.getFullYear() % 100; y += y > cy ? 1900 : 2000; }
    return `${y}-${z(+m[1])}-${z(+m[2])}`; }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${z(+m[2])}-${z(+m[3])}`;
  const d = new Date(s); return isNaN(+d) ? '' : ymd(d);
}
export function roleOf(pos: string, dob: string): string {
  const p = (pos || '').toLowerCase();
  if (/head|primary/.test(p)) return 'Head';
  if (/spouse|wife|husband|partner/.test(p)) return 'Spouse';
  if (/child|son|daughter|dependent|minor/.test(p)) return 'Child';
  const a = age(dob || null);
  if (a != null) return a < 18 ? 'Child' : 'Adult';
  return p ? 'Other' : 'Adult';
}

export type ImportPerson = {
  f1_person_id: string; first_name: string; last_name: string; role: string; role_from_position: boolean;
  birth_date: string; member_status: string; email: string; phone: string; gender: string;
};
export type ImportHousehold = { f1_household_id: string; name: string; address: string; phone: string; email: string; service: string; people: ImportPerson[] };

export function buildImport(rows: string[][], map: ColMap, opts: { skip: string; service: string }) {
  const get = (r: string[], k: Target) => { const i = map[k]; return i != null ? String(r[i] ?? '').trim() : ''; };
  const skips = opts.skip.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const groups = new Map<string, string[][]>(); let skipped = 0, nameless = 0;
  for (const r of rows) {
    const st = get(r, 'status').toLowerCase();
    if (st && skips.some(s => st.includes(s))) { skipped++; continue; }
    const first = get(r, 'goes') || get(r, 'first'), last = get(r, 'last');
    if (!first && !last) { nameless++; continue; }
    const hid = get(r, 'hhid'), key = hid || ('k:' + (last + '|' + get(r, 'addr')).toLowerCase());
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const households: ImportHousehold[] = [];
  for (const [key, rs] of groups) {
    const people: ImportPerson[] = rs.map(r => {
      const dob = normDate(get(r, 'dob')), pos = get(r, 'pos');
      return {
        f1_person_id: get(r, 'pid'), first_name: get(r, 'goes') || get(r, 'first'), last_name: get(r, 'last'),
        role: roleOf(pos, dob), role_from_position: !!pos, birth_date: dob, member_status: get(r, 'status'),
        email: get(r, 'email'), phone: get(r, 'mobile') || get(r, 'phone'), gender: get(r, 'gender'),
      };
    });
    const r0 = rs.find(r => get(r, 'addr')) || rs[0];
    const address = [get(r0, 'addr'), [get(r0, 'city'), [get(r0, 'state'), get(r0, 'zip')].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
    const lead = people.find(p => p.role === 'Head') || people.find(p => p.role !== 'Child') || people[0];
    households.push({
      f1_household_id: key, name: autoName(people), address,
      phone: rs.map(r => get(r, 'phone')).find(Boolean) || lead?.phone || '',
      email: lead?.email || '', service: opts.service, people,
    });
  }
  return { households, skipped, nameless, people: households.reduce((a, h) => a + h.people.length, 0) };
}

/** "Last, First & First" from the adults, heads first (as in the prototype). */
export function autoName(people: Pick<ImportPerson, 'role' | 'first_name' | 'last_name' | 'birth_date'>[]) {
  const rk = (m: { role: string }) => m.role === 'Head' ? 0 : m.role === 'Spouse' ? 1 : 2;
  const ad = people.filter(m => m.role !== 'Child' && !((age(m.birth_date || null) ?? 99) < 18)).sort((a, b) => rk(a) - rk(b));
  const last = (ad[0] || people[0] || { last_name: '' }).last_name;
  const firsts = ad.slice(0, 2).map(m => m.first_name).filter(Boolean).join(' & ');
  return last ? last + (firsts ? ', ' + firsts : '') : (firsts || 'Household');
}
