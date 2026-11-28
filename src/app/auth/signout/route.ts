import { NextResponse, type NextRequest } from 'next/server';
import { here } from '@/lib/here';
import { supabaseServer } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  const e = req.nextUrl.searchParams.get('e');
  return NextResponse.redirect(here(req, '/login' + (e ? '?e=' + encodeURIComponent(e) : '')), { status: 303 });
}
