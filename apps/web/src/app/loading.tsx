import { EmptyState } from '../shared/ui/empty-state';

export default function Loading() {
  return (
    <div role="status">
      <EmptyState title="Загружаем заявку…" />
    </div>
  );
}
