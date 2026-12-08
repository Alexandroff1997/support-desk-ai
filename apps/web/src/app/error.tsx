'use client';

import { Button } from '../shared/ui/button';
import { EmptyState } from '../shared/ui/empty-state';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="content-container max-w-4xl py-8">
      <EmptyState
        title="Не удалось открыть страницу"
        titleClassName="text-error"
        description="Попробуйте загрузить её ещё раз."
        action={<Button onClick={reset}>Повторить</Button>}
      />
    </div>
  );
}
