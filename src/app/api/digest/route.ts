import { createClient } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase/env';
import { buildEmail, isSendTime, localParts, type DigestData } from '@/lib/digest';
import { mailer, siteUrl } from '@/lib/mailer';

// Called by Vercel's scheduler on Mondays (see vercel.json). It runs twice, at 12:00 and
// 13:00 UTC, and only sends in the run that falls at 7 a.m. Central, so daylight saving
// time is handled. Each week can only be sent once.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc('weekly_digest', { p_token: secret });
  if (error) return Response.json({ sent: 0, reason: 'database: ' + error.message }, { status: 500 });
  const dg = data as DigestData, now = new Date();
  if (!dg.enabled) return Response.json({ sent: 0, reason: 'turned off in Admin' });
  if (!isSendTime(now, dg.time_zone) && req.nextUrl.searchParams.get('force') !== '1') return Response.json({ sent: 0, reason: 'not 7 a.m. Monday in ' + dg.time_zone });
  const send = mailer();
  if (!send) return Response.json({ sent: 0, reason: 'email (SMTP) settings missing' }, { status: 500 });
  const { data: claimed, error: e2 } = await sb.rpc('claim_digest_run', { p_token: secret, p_week: localParts(now, dg.time_zone).date });
  if (e2) return Response.json({ sent: 0, reason: 'database: ' + e2.message }, { status: 500 });
  if (!claimed) return Response.json({ sent: 0, reason: 'already sent this week' });
  const site = siteUrl(req.nextUrl.origin);
  const failed: string[] = [];
  let sent = 0;
  for (const s of dg.staff) {
    try { await send(s.email, buildEmail(s, site, dg.today)); sent++; } catch { failed.push(s.email); }
  }
  return Response.json({ sent, failed });
}
