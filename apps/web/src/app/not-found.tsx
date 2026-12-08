import Link from 'next/link';
import { EmptyState } from '../shared/ui/empty-state';

export default function NotFound() {
  return (
    <div className="content-container max-w-4xl py-8">
      <EmptyState
        title="Страница не найдена"
        action={(
          <Link href="/" className="inline-flex min-h-11 items-center rounded-lg px-3 font-semibold text-action underline underline-offset-4 hover:text-action-hover">
            Вернуться к заявке
          </Link>
        )}
      />
    </div>
  );
}
