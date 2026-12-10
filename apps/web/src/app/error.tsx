'use client';

import { Button } from '../shared/ui/button';
import { EmptyState } from '../shared/ui/empty-state';

export default function ErrorPage() {
  return (
    <div className="page-frame max-w-xl">
      <EmptyState
        title="Не удалось открыть страницу"
        heading="h1"
        description="Попробуйте загрузить её ещё раз."
        action={<Button onClick={() => location.reload()}>Повторить</Button>}
      />
    </div>
  );
}
