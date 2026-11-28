// Domain model and pure helpers, ported from the prototype (next-step-prototype.html).

export type Status = 'engage' | 'set' | 'land' | 'done' | 'lost';
export type Role = 'admin' | 'staff';

export type Team = { id: string; name: string; is_rm: boolean; is_shepherd: boolean };
export type Staff = { email: string; role: Role; team_id: string | null };
export type ListItem = { id: string; name: string; sort_order: number };
export type HouseholdRow = {
  id: string; name: string; address: string; phone: string; email: string; service: string;
  rm_id: string | null; next_touch_on: string | null; next_touch_plan: string; last_touch_on: string | null;
  f1_household_id: string | null; is_sample: boolean; created_at: string;
};
export type PersonRow = {
  id: string; household_id: string; first_name: string; last_name: string; role: string;
  birth_date: string | null; gender: string; member_status: string; email: string; phone: string;
  shepherd_id: string | null; created_at: string;
};
export type StepRow = {
  id: string; person_id: string; type_id: string; source_id: string | null; owner_id: string | null;
  status: Status; is_primary: boolean; ask: string; due_on: string | null; created_at: string;
};
export type EventRow = { id: number; next_step_id: string; from_status: Status | null; to_status: Status; changed_at: string; changed_by: string | null };
export type TouchRow = {
  id: string; household_id: string; person_id: string | null; kind: string; by_id: string | null;
  note: string; touched_on: string; created_at: string; created_by: string | null;
};
export type NoteRow = { person_id: string; body: string };
export type FeedbackRow = { id: string; screen: string; note: string; created_by: string | null; created_at: string };

export type Raw = {
  team: Team[]; staff: Staff[]; types: ListItem[]; sources: ListItem[]; households: HouseholdRow[];
  people: PersonRow[]; notes: NoteRow[]; steps: StepRow[]; events: EventRow[]; touches: TouchRow[]; feedback: FeedbackRow[];
};

export type LogEntry = { st: Status; d: string; from: Status | null };
export type Step = StepRow & { log: LogEntry[] };
export type Person = PersonRow & { steps: Step[]; note: string };
export type Household = HouseholdRow & { members: Person[]; touches: TouchRow[] };
export type Data = Raw & { hh: Map<string, Household>; list: Household[] };

// ---------- dates (device local time, like the prototype) ----------
const z = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
export const today = () => ymd(new Date());
export const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return ymd(d); };
export const daysSince = (s: string | null) => s ? Math.round((+new Date(today() + 'T12:00') - +new Date(s + 'T12:00')) / 864e5) : null;
export const fmtD = (s: string | null | undefined) => {
  if (!s) return '';
  const d = new Date(s + 'T12:00');
  if (isNaN(+d)) return s;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
};
export const plural = (n: number, w: string) => n + ' ' + (n === 1 ? w : w === 'person' ? 'people' : w + 's');

// ---------- constants ----------
export const SEQ = [
  { id: 'engage', name: 'Engage', sub: 'Interest spotted', todo: 'Make the ask', days: 3 },
  { id: 'set', name: 'Set', sub: 'Specific ask made', todo: 'Follow up on the ask', days: 7 },
  { id: 'land', name: 'Land', sub: 'Taking the step', todo: '30-day check: does someone know their name?', days: 30 },
  { id: 'done', name: 'Landed', sub: 'Still connected at 30 days', todo: '', days: 0 },
] as const;
export const ALLST = [...SEQ, { id: 'lost', name: 'Lost', sub: 'Lost the fish', todo: '', days: 0 }] as const;
export type StDef = (typeof ALLST)[number];
export const stOf = (id: string | null | undefined): StDef => ALLST.find(x => x.id === id) || SEQ[0];
export const sIdx = (id: string) => SEQ.findIndex(x => x.id === id);
export const ROLES = ['Head', 'Spouse', 'Adult', 'Child', 'Other'];
export const SVCS = ['Equipping 8:30', 'Equipping 9:45', 'Exploring 11:00', 'Online', 'Mixed'];
export const TOUCH = ['Call', 'Text', 'Email', 'Coffee or meal', 'Home visit', 'Prayed with', 'Sunday conversation', 'Card or note'];
export const TLBL = { due: 'Touch due', never: 'Never contacted', stale: '30+ days quiet', ok: 'Recently touched' } as const;
export type TouchState = keyof typeof TLBL;
export const DELETE_PHRASE = 'DELETE ALL PILOT DATA';

/** New due date when a step moves into a status. */
export const dueFor = (st: Status) => { const q = stOf(st); return q.days ? addDays(today(), q.days) : null; };

// ---------- assembling ----------
export function assemble(r: Raw): Data {
  const byStep = new Map<string, EventRow[]>();
  for (const e of r.events) { const a = byStep.get(e.next_step_id) || []; a.push(e); byStep.set(e.next_step_id, a); }
  const notes = new Map(r.notes.map(n => [n.person_id, n.body]));
  const stepsByP = new Map<string, Step[]>();
  for (const s of r.steps) {
    const ev = (byStep.get(s.id) || []).sort((a, b) => a.changed_at.localeCompare(b.changed_at) || a.id - b.id);
    const st: Step = { ...s, log: ev.map(e => ({ st: e.to_status, d: ymd(new Date(e.changed_at)), from: e.from_status })) };
    const a = stepsByP.get(s.person_id) || []; a.push(st); stepsByP.set(s.person_id, a);
  }
  const hh = new Map<string, Household>();
  for (const h of r.households) hh.set(h.id, { ...h, members: [], touches: [] });
  const roleRank = (p: PersonRow) => Math.max(0, ROLES.indexOf(p.role));
  for (const p of [...r.people].sort((a, b) => roleRank(a) - roleRank(b) || a.created_at.localeCompare(b.created_at))) {
    const h = hh.get(p.household_id);
    if (h) h.members.push({ ...p, steps: (stepsByP.get(p.id) || []).sort((a, b) => a.created_at.localeCompare(b.created_at)), note: notes.get(p.id) || '' });
  }
  for (const t of [...r.touches].sort((a, b) => b.touched_on.localeCompare(a.touched_on) || b.created_at.localeCompare(a.created_at))) {
    hh.get(t.household_id)?.touches.push(t);
  }
  return { ...r, hh, list: [...hh.values()] };
}

// ---------- helpers mirroring the prototype ----------
export const nameOf = (list: { id: string; name: string }[], id: string | null | undefined, fallback = '') =>
  (list.find(x => x.id === id) || { name: id ? '(removed)' : fallback }).name;
export const catColor = (types: ListItem[], id: string | null) => {
  const n = types.length, i = types.findIndex(c => c.id === id);
  return i < 0 ? '#8a958f' : `hsl(${Math.round(20 + 300 * i / Math.max(1, n))} 55% 44%)`;
};
export const age = (d: string | null) => {
  if (!d) return null;
  const b = new Date(d + 'T12:00'); if (isNaN(+b)) return null;
  const n = new Date(); let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
};
export const isAdult = (m: PersonRow) => m.role !== 'Child' && !((age(m.birth_date) ?? 99) < 18);
export const fullName = (m: { first_name: string; last_name: string }) => [m.first_name, m.last_name].filter(Boolean).join(' ') || 'Unnamed';
export const live = (s: { status: Status }) => s.status !== 'done' && s.status !== 'lost';
export const owner = (m: PersonRow, s: StepRow) => s.owner_id || m.shepherd_id || '';
export const since = (s: Step) => s.log.length ? daysSince(s.log[s.log.length - 1].d) : null;
export const reached = (s: Step, st: Status) => (s.log.find(x => x.st === st) || { d: '' }).d;
export function touchState(h: HouseholdRow): TouchState {
  const t = today();
  if (h.next_touch_on && h.next_touch_on <= t) return 'due';
  if (!h.last_touch_on) return 'never';
  if ((daysSince(h.last_touch_on) ?? 0) > 30) return 'stale';
  return 'ok';
}
export type PStep = { h: Household; m: Person; s: Step };
export const people = (d: Data) => d.list.flatMap(h => h.members.map(m => ({ h, m })));
export const allSteps = (d: Data): PStep[] => d.list.flatMap(h => h.members.flatMap(m => m.steps.map(s => ({ h, m, s }))));
export const memberLine = (h: Household) =>
  h.members.filter(isAdult).map(m => m.first_name || m.last_name).filter(Boolean).join(', ') || plural(h.members.length, 'person');
export const hit = (s: string | null | undefined, q: string) => String(s || '').toLowerCase().includes(q);
export const matchH = (h: Household, q: string) => !q || hit(h.name, q) || h.members.some(m => hit(fullName(m) + ' ' + (m.email || ''), q));

/** Horizon's fiscal year runs July–June. */
export function fiscalQuarter() {
  const n = new Date(), m = n.getMonth(), y = n.getFullYear(), fy = m >= 6 ? y : y - 1, q = Math.floor(((m + 6) % 12) / 3) + 1;
  return { start: ymd(new Date(fy, 6 + (q - 1) * 3, 1)), label: `Q${q} FY${z((fy + 1) % 100)}` };
}

export const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCSV = (rows: unknown[][]) => rows.map(r => r.map(csvCell).join(',')).join('\r\n');
