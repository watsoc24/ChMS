import type { NextRequest } from 'next/server';
import { currentStaff } from '@/lib/supabase/server';
import { buildEmail, type DigestData } from '@/lib/digest';
import { mailer, siteUrl } from '@/lib/mailer';

// Admin → "Email me my weekly list now": sends the admin their own digest only.
export async function POST(req: NextRequest) {
  const { sb, staff } = await currentStaff();
  if (staff?.role !== 'admin') return new Response('Admin only.', { status: 403 });
  const send = mailer();
  if (!send) return new Response('the email (SMTP) settings are not in Vercel yet. See SETUP.md step 11.', { status: 500 });
  const { data, error } = await sb.rpc('weekly_digest');
  if (error) return new Response(error.message, { status: 500 });
  const dg = data as DigestData;
  const mine = dg.staff.find(s => s.email === staff.email);
  if (!mine) return new Response('your login is not linked to a team name (Admin → Staff access), so there is no list to send.', { status: 400 });
  try { await send(staff.email, buildEmail(mine, siteUrl(req.nextUrl.origin), dg.today)); }
  catch (e) { return new Response('the email server refused it: ' + (e as Error).message, { status: 502 }); }
  return new Response('ok');
}
