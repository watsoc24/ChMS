'use client';
// Loads every pilot table once (it's small: ~40 households) and keeps it fresh.
// All reads and writes go straight to Supabase with the signed-in user's
// session, so row-level security decides what is allowed.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase/client';
import { assemble, type Data, type Raw, type Role } from '@/lib/model';

type Me = { email: string; role: Role; teamId: string | null };
export type Filters = { q: string; rm: string; ow: string; cat: string; src: string; svc: string; tf: string; pri: boolean };
const F0: Filters = { q: '', rm: '', ow: '', cat: '', src: '', svc: '', tf: '', pri: false };

type Ctx = {
  d: Data | null; me: Me; sb: SupabaseClient;
  viewer: string; setViewer: (id: string) => void;            // whose follow-up list Today shows
  f: Filters; setF: (p: Partial<Filters>) => void;
  live: string; note: string; setNote: (s: string) => void;
  /** Run a write. Throws are shown to the user; data reloads afterwards. */
  run: (fn: (sb: SupabaseClient) => PromiseLike<unknown>, opt?: { optimistic?: (r: Raw) => Raw }) => Promise<boolean>;
  reload: () => Promise<void>;
};
const C = createContext<Ctx | null>(null);
export const useStore = () => { const c = useContext(C); if (!c) throw new Error('no store'); return c; };

const TABLES: [keyof Raw, string, string][] = [
  ['team', 'team', 'created_at'], ['staff', 'allowed_staff', 'created_at'], ['types', 'next_step_types', 'sort_order'],
  ['sources', 'sources', 'sort_order'], ['households', 'households', 'created_at'], ['people', 'people', 'created_at'],
  ['notes', 'shepherd_notes', 'person_id'], ['steps', 'next_steps', 'created_at'], ['events', 'step_events', 'id'],
  ['touches', 'touches', 'created_at'], ['feedback', 'feedback', 'created_at'],
  ['settings', 'app_settings', 'id'], ['activity', 'activity', 'id'],
];

async function fetchAll(sb: SupabaseClient, table: string, order: string) {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').order(order).range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/** Throw if a Supabase call returned an error (so `run` can report it). */
export async function ok<T extends { error: { message: string } | null }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(r.error.message);
  return r;
}

const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export function StoreProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [raw, setRaw] = useState<Raw | null>(null);
  const [live, setLive] = useState('Connecting…');
  const [note, setNote] = useState('');
  const [f, setFState] = useState<Filters>(F0);
  const [viewer, setViewerState] = useState<string>(() =>
    (typeof window !== 'undefined' ? lsGet('ns-viewer') : null) ?? (me.teamId || ''));
  const pending = useRef(0);

  const setViewer = useCallback((id: string) => { setViewerState(id); lsSet('ns-viewer', id); }, []);
  const setF = useCallback((p: Partial<Filters>) => setFState(o => ({ ...o, ...p })), []);

  const reload = useCallback(async () => {
    try {
      const parts = await Promise.all(TABLES.map(([, t, o]) => fetchAll(sb, t, o)));
      if (pending.current) return;                 // a write is in flight; its own reload will follow
      const r = {} as Record<string, unknown>;
      TABLES.forEach(([k], i) => { r[k] = parts[i]; });
      setRaw(r as Raw);
      setLive('Live, shared with your team');
    } catch (e) {
      setLive('Not connected');
      setNote("Can't reach the register right now (" + ((e as Error).message || 'network') + '). It will retry.');
    }
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; state is set after the network returns
    reload();
    sb.rpc('record_activity', { kind: 'open' }).then(() => {}, () => {}); // pilot usage stats (deduped hourly)
    const onVis = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 60000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t); };
  }, [reload, sb]);

  const run = useCallback<Ctx['run']>(async (fn, opt) => {
    pending.current++;
    if (opt?.optimistic) setRaw(r => (r ? opt.optimistic!(r) : r));
    setLive('Saving…');
    let good = true;
    try { await fn(sb); }
    catch (e) { good = false; setNote('A change did not save: ' + ((e as Error).message || e)); }
    pending.current--;
    if (!pending.current) await reload();
    return good;
  }, [sb, reload]);

  const d = useMemo(() => (raw ? assemble(raw) : null), [raw]);
  const value = useMemo(() => ({ d, me, sb, viewer, setViewer, f, setF, live, note, setNote, run, reload }),
    [d, me, sb, viewer, setViewer, f, setF, live, note, run, reload]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

/** Optimistic helper: patch one row of a raw table locally. */
export function patchRow<K extends keyof Raw>(key: K, match: (row: Raw[K][number]) => boolean, fields: Partial<Raw[K][number]>) {
  return (r: Raw): Raw => ({ ...r, [key]: (r[key] as Raw[K][number][]).map(x => (match(x) ? { ...x, ...fields } : x)) });
}
