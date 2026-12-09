import Link from 'next/link';
import { EmptyState } from '../shared/ui/empty-state';

export default function NotFound() {
  return (
    <div className="page-frame max-w-xl">
      <EmptyState
        title="Страница не найдена"
        heading="h1"
        action={(
          <Link href="/" className="app-action bg-action text-on-action hover:bg-action-hover">
            Вернуться к заявке
          </Link>
        )}
      />
    </div>
  );
}
