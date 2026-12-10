import { redirect } from 'next/navigation';
import { getServerSession } from '../../entities/session/api/get-me.server';
import { sessionHome } from '../../entities/session/model/session-home';
import { SessionLoginForm } from '../../features/sign-in/ui/session-login-form';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string | string[]; returnTo?: string | string[] }> }) {
  const user = await getServerSession();
  if (user) redirect(sessionHome(user.role));
  const params = await searchParams;
  const expired = params.reason === 'expired';
  const returnTo = typeof params.returnTo === 'string' ? params.returnTo : undefined;

  return (
    <div className="session-login page-frame grid content-center">
      <section aria-labelledby="login-heading" className="app-panel mx-auto w-full max-w-md p-4 sm:p-6">
        <h1 id="login-heading" className="page-heading mb-5">Вход</h1>
        {expired && <p role="status" className="mb-4 rounded-(--support-control-radius) bg-panel px-4 py-2 text-muted">Сессия завершилась. Войдите снова.</p>}
        <SessionLoginForm returnTo={returnTo} />
      </section>
    </div>
  );
}
