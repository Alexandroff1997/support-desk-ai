import Link from 'next/link';
import { getServerSession } from '../entities/session/api/get-me.server';
import { sessionHome } from '../entities/session/model/session-home';
import { EmptyState } from '../shared/ui/empty-state';

export default async function NotFound() {
  const user = await getServerSession();
  const href = user ? sessionHome(user.role) : '/';
  const label = user ? 'К рабочему списку' : 'Вернуться к демо-обращению';
  return (
    <div className="page-frame max-w-xl">
      <EmptyState
        title="Страница не найдена"
        heading="h1"
        action={(
          <Link href={href} className="app-action bg-action text-on-action hover:bg-action-hover">
            {label}
          </Link>
        )}
      />
    </div>
  );
}
