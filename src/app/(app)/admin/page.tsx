import { redirect } from 'next/navigation';
import { currentStaff } from '@/lib/supabase/server';
import Admin from '@/components/views/Admin';

export default async function Page() {
  const { staff } = await currentStaff();
  if (staff?.role !== 'admin') redirect('/');
  return <Admin />;
}
