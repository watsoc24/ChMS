import { redirect } from 'next/navigation';
import { currentStaff } from '@/lib/supabase/server';
import { StoreProvider } from '@/components/Store';
import Shell from '@/components/Shell';
import SignOutNotStaff from './SignOutNotStaff';

// Every app screen requires a signed-in user whose email is on the staff list.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, staff } = await currentStaff();
  if (!user) redirect('/login');
  if (!staff) return <SignOutNotStaff />;
  return (
    <StoreProvider me={{ email: staff.email, role: staff.role, teamId: staff.team_id }}>
      <Shell>{children}</Shell>
    </StoreProvider>
  );
}
