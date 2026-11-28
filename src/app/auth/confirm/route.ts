import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { here } from '@/lib/here';
import { supabaseServer } from '@/lib/supabase/server';

// The magic link lands here. Works with either the token_hash link (our email
// template, works even if opened in a different browser) or the default ?code= link.
export async function GET(req: NextRequest) {
  const u = req.nextUrl, sb = await supabaseServer();
  const token_hash = u.searchParams.get('token_hash'), type = u.searchParams.get('type') as EmailOtpType | null;
  const code = u.searchParams.get('code');
  let ok = false;
  if (token_hash && type) ok = !(await sb.auth.verifyOtp({ token_hash, type })).error;
  else if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  if (ok) await sb.rpc('record_activity', { kind: 'sign_in' });
  return NextResponse.redirect(here(req, ok ? '/' : '/login?e=link'));
}
