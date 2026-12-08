'use client';

import { Button } from '../shared/ui/button';
import { EmptyState } from '../shared/ui/empty-state';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <EmptyState
      title="Не удалось открыть страницу"
      description="Попробуйте загрузить её ещё раз."
      action={<Button onClick={reset}>Повторить</Button>}
    />
  );
}
