import LoginForm from './LoginForm';

const NOTICES: Record<string, string> = {
  notstaff: "You signed in with an email that isn't on the staff list, so you've been signed out.",
  link: 'That sign-in link has expired or was already used. Send a new one.',
};

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <>
      <header className="top">
        <div className="brand"><h1>Next Step</h1><p>Horizon discipleship register · <span className="pilot">Pilot</span></p></div>
      </header>
      <main style={{ maxWidth: 480 }}>
        <LoginForm notice={NOTICES[e || ''] || ''} />
      </main>
    </>
  );
}
