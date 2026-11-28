'use client';
import { useActionState } from 'react';
import { login, type LoginState } from './actions';

const start: LoginState = { step: 'email', email: '', msg: '', err: false };

export default function LoginForm({ notice }: { notice: string }) {
  const [s, act, busy] = useActionState(login, start);
  if (s.step === 'code') return (
    <form action={act} className="panel">
      <h3>Check your email</h3>
      <p className={s.err ? 'warn' : ''}>{s.msg}</p>
      <label className="fld"><span>6-digit code</span>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" required /></label>
      <p className="row" style={{ marginTop: 12 }}>
        <button className="btn pri" name="intent" value="code" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
        <button className="btn" name="intent" value="reset" formNoValidate>Use a different email</button>
      </p>
    </form>
  );
  return (
    <form action={act} className="panel">
      <h3>Sign in</h3>
      <p>Staff only. We email you a one-time sign-in link and code. There is no password.</p>
      {notice && !s.msg && <p className="warn">{notice}</p>}
      {s.err && <p className="warn">{s.msg}</p>}
      <label className="fld"><span>Your church email</span>
        <input name="email" type="email" autoComplete="email" defaultValue={s.email} required /></label>
      <p style={{ marginTop: 12 }}><button className="btn pri" name="intent" value="send" disabled={busy}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button></p>
    </form>
  );
}
