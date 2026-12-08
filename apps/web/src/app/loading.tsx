import { EmptyState } from '../shared/ui/empty-state';

export default function Loading() {
  return (
    <div role="status" className="content-container max-w-4xl py-8">
      <EmptyState title="Загружаем заявку…" />
    </div>
  );
}
