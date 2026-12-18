import { redirect } from 'next/navigation';
import { getServerSession } from '../../entities/session/api/get-me.server';
import { sessionHome } from '../../entities/session/model/session-home';
import { SessionLoginForm } from '../../features/sign-in/ui/session-login-form';
import styles from './login.module.css';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string | string[]; returnTo?: string | string[] }> }) {
  const user = await getServerSession();
  if (user) redirect(sessionHome(user.role));
  const params = await searchParams;
  const expired = params.reason === 'expired';
  const returnTo = typeof params.returnTo === 'string' ? params.returnTo : undefined;

  return (
    <div className={styles.screen}>
      <section aria-labelledby="login-heading" className={styles.panel}>
        <h1 id="login-heading">Вход</h1>
        {expired && <p role="status" className={styles.expired}>Сессия завершилась. Войдите снова.</p>}
        <SessionLoginForm returnTo={returnTo} />
      </section>
    </div>
  );
}
