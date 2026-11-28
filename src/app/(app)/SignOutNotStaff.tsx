'use client';
import { useEffect, useRef } from 'react';

// Signed in, but the email isn't (or is no longer) on the staff list: sign out.
export default function SignOutNotStaff() {
  const f = useRef<HTMLFormElement>(null);
  useEffect(() => { f.current?.submit(); }, []);
  return <form ref={f} action="/auth/signout?e=notstaff" method="post"><p className="empty" style={{ padding: 20 }}>Signing you out…</p></form>;
}
