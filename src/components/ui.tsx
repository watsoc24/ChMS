'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Team } from '@/lib/model';

export type Opt = [string, string];
export const Options = ({ list, blank }: { list: Opt[]; blank?: string }) => (
  <>{blank != null && <option value="">{blank}</option>}{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>
);
/** Team options, keeping a removed person visible if they're still assigned. */
export const teamOpts = (list: Team[], val: string | null | undefined, all: Team[]): Opt[] => {
  const l: Opt[] = list.map(t => [t.id, t.name]);
  if (val && !l.some(([id]) => id === val)) l.push([val, (all.find(t => t.id === val) || { name: '(removed)' }).name]);
  return l;
};

/** Text input that saves when you leave the field (like the prototype's "change"). */
export function TextIn({ label, value, onSave, type = 'text', cls = '', placeholder, className, aria }: {
  label?: string; value: string | null | undefined; onSave: (v: string) => void; type?: string; cls?: string;
  placeholder?: string; className?: string; aria?: string;
}) {
  const v0 = value || '';
  const input = (
    <input type={type} defaultValue={v0} placeholder={placeholder} className={className} aria-label={aria}
      onBlur={e => { const v = e.target.value.trim(); if (v !== v0) onSave(v); }}
      onKeyDown={e => { if (e.key === 'Enter' && type !== 'textarea') (e.target as HTMLInputElement).blur(); }} />
  );
  return label ? <label className={'fld ' + cls}><span>{label}</span>{input}</label> : input;
}
export function TextArea({ label, value, onSave, cls = '' }: { label: string; value: string; onSave: (v: string) => void; cls?: string }) {
  return <label className={'fld ' + cls}><span>{label}</span>
    <textarea defaultValue={value} onBlur={e => { const v = e.target.value; if (v.trim() !== value.trim()) onSave(v.trim()); }} /></label>;
}
/** Date and select controls save immediately on change. */
export function DateIn({ label, value, onSave, cls = '' }: { label: string; value: string | null; onSave: (v: string | null) => void; cls?: string }) {
  return <label className={'fld ' + cls}><span>{label}</span>
    <input type="date" defaultValue={value || ''} onChange={e => onSave(e.target.value || null)} /></label>;
}
export function Sel({ label, value, list, blank, onSave, cls = '' }: {
  label: string; value: string | null | undefined; list: Opt[]; blank?: string; onSave: (v: string) => void; cls?: string;
}) {
  return <label className={'fld ' + cls}><span>{label}</span>
    <select value={value || ''} onChange={e => onSave(e.target.value)}><Options list={list} blank={blank} /></select></label>;
}

// ---------- confirm dialog ----------
type Ask = (msg: string, yes: () => void, label?: string) => void;
const AskC = createContext<Ask>(() => {});
export const useAsk = () => useContext(AskC);
export function AskProvider({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState<{ msg: string; yes: () => void; label: string } | null>(null);
  const ask = useCallback<Ask>((msg, yes, label = 'Delete') => setQ({ msg, yes, label }), []);
  useEffect(() => {
    if (!q) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setQ(null); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [q]);
  return <AskC.Provider value={ask}>{children}
    {q && <div id="confirm"><div className="cbox" role="alertdialog" aria-modal="true"><p>{q.msg}</p>
      <div className="row"><button className="btn" onClick={() => setQ(null)} autoFocus>Keep</button>
        <button className="btn danger" onClick={() => { const y = q.yes; setQ(null); y(); }}>{q.label}</button></div></div></div>}
  </AskC.Provider>;
}

// ---------- household sheet open/close via ?h= in the URL ----------
let openedInApp = false; // so Close can use Back (and the iPhone back swipe matches)
export const sheetGone = () => { openedInApp = false; };
export function useSheet() {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  const open = useCallback((id: string) => { openedInApp = true; router.push(`${path}?h=${encodeURIComponent(id)}`, { scroll: false }); }, [router, path]);
  const close = useCallback(() => {
    if (openedInApp) { openedInApp = false; router.back(); }
    else router.replace(path, { scroll: false });
  }, [router, path]);
  return { id: sp.get('h'), open, close };
}
