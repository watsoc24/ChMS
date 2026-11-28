import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { SUPABASE_KEY, SUPABASE_URL } from './env';

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: list => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* called from a Server Component; the proxy refreshes cookies instead */ }
      },
    },
  });
}

/** The signed-in user's staff record, or null if not signed in / not on the staff list. */
export async function currentStaff() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user?.email) return { sb, user: null, staff: null };
  const { data } = await sb.from('allowed_staff').select('email, role, team_id').eq('email', user.email.toLowerCase()).maybeSingle();
  return { sb, user, staff: data as { email: string; role: 'admin' | 'staff'; team_id: string | null } | null };
}
