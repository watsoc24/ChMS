'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ok, useStore } from './Store';
import { AskProvider } from './ui';
import Sheet from './Sheet';

const TABS = [
  { href: '/', label: 'Today' }, { href: '/steps', label: 'Next steps' }, { href: '/households', label: 'Households' },
  { href: '/insights', label: 'Insights' }, { href: '/admin', label: 'Admin', admin: true },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const { me, live, note, setNote } = useStore();
  const path = usePathname();
  const [fb, setFb] = useState(false);
  const tabs = TABS.filter(t => !t.admin || me.role === 'admin');
  useEffect(() => { const o = () => setFb(true); addEventListener('ns-feedback', o); return () => removeEventListener('ns-feedback', o); }, []);
  return (
    <AskProvider>
      <header className="top">
        <div className="brand">
          <h1>Next Step</h1>
          <p>Horizon discipleship register · <span className="pilot">Pilot</span> · <span>{live}</span></p>
          <div className="hdr-actions">
            <button className="hbtn" onClick={() => setFb(true)}>Feedback</button>
            <form action="/auth/signout" method="post"><button className="hbtn" title={me.email}>Sign out</button></form>
          </div>
        </div>
        <nav className={'tabs' + (tabs.length === 4 ? ' n4' : '')} aria-label="Views">
          {tabs.map(t => (
            <Link key={t.href} href={t.href} aria-current={path === t.href ? 'page' : 'false'}>{t.label}</Link>
          ))}
        </nav>
      </header>
      {note && <div id="note"><span>{note}</span><button className="btn" onClick={() => setNote('')}>Dismiss</button></div>}
      <main id="main">{children}</main>
      <Suspense>
        <Sheet />
        {fb && <Feedback onClose={() => setFb(false)} />}
      </Suspense>
    </AskProvider>
  );
}

const LABEL: Record<string, string> = { '/': 'Today', '/steps': 'Next steps', '/households': 'Households', '/insights': 'Insights', '/admin': 'Admin' };

function Feedback({ onClose }: { onClose: () => void }) {
  const { run, setNote } = useStore();
  const path = usePathname(), sp = useSearchParams();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const screen = (LABEL[path] || path) + (sp.get('h') ? ' › household sheet' : '') + ` (${path}${sp.toString() ? '?' + sp : ''})`;
  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    const good = await run(sb => ok(sb.from('feedback').insert({ screen, note: text.trim() })));
    setBusy(false);
    if (good) { onClose(); setNote('Thanks. Your feedback was saved with the screen you were on.'); }
  }
  return (
    <div id="confirm" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cbox" role="dialog" aria-modal="true" aria-label="Send feedback">
        <h3 style={{ font: '400 24px/1.1 var(--font-serif),serif', marginBottom: 6 }}>Pilot feedback</h3>
        <p className="sub" style={{ marginTop: 0 }}>What worked, what was confusing, what&apos;s missing? We&apos;ll save it with this screen: <b>{LABEL[path] || path}{sp.get('h') ? ' › household sheet' : ''}</b>.</p>
        <textarea autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Feedback" />
        <div className="row"><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn pri" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Saving…' : 'Send feedback'}</button></div>
      </div>
    </div>
  );
}
