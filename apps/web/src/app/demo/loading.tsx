import { EmptyState } from '../../shared/ui/empty-state';

export default function Loading() {
  return (
    <div role="status" className="page-frame max-w-xl">
      <EmptyState title="Загружаем заявку…" heading="h1" />
    </div>
  );
}
