'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

export type LoginState = { step: 'email' | 'code'; email: string; msg: string; err: boolean };

async function origin() {
  const h = await headers();
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const host = h.get('x-forwarded-host') || h.get('host');
  const proto = h.get('x-forwarded-proto') || 'https';
  return `${proto}://${host}`;
}

async function sendLink(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { step: 'email', email, msg: 'Enter a full email address.', err: true };
  const sb = await supabaseServer();
  const { data: allowed, error: e1 } = await sb.rpc('email_is_allowed', { check_email: email });
  if (e1) return { step: 'email', email, msg: 'Could not reach the database. Try again in a minute.', err: true };
  if (!allowed) return { step: 'email', email, msg: "That email isn't on the Next Step staff list. Ask your admin to add it.", err: true };
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${await origin()}/auth/confirm`, shouldCreateUser: true } });
  if (error) return { step: 'email', email, msg: 'The email could not be sent: ' + error.message, err: true };
  return { step: 'code', email, msg: `Check ${email} for a sign-in link. Open it on this phone, or type the 6-digit code from the email below.`, err: false };
}

async function verifyCode(prev: LoginState, form: FormData): Promise<LoginState> {
  const token = String(form.get('code') || '').replace(/\D/g, '');
  if (token.length < 6) return { ...prev, msg: 'Enter the code from the email.', err: true };
  const sb = await supabaseServer();
  const { error } = await sb.auth.verifyOtp({ email: prev.email, token, type: 'email' });
  if (error) return { ...prev, msg: 'That code did not work. It may have expired; send a new link.', err: true };
  await sb.rpc('record_activity', { kind: 'sign_in' });
  redirect('/');
}

export async function login(prev: LoginState, form: FormData): Promise<LoginState> {
  const intent = form.get('intent');
  if (intent === 'reset') return { step: 'email', email: prev.email, msg: '', err: false };
  if (intent === 'code') return verifyCode(prev, form);
  return sendLink(prev, form);
}
