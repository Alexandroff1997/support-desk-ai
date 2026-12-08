'use client';

import { type ReactNode, useId, useRef } from 'react';
import { Button } from './button';

type DialogProps = {
  title: string;
  triggerLabel: string;
  children: ReactNode;
};

export function Dialog({ title, triggerLabel, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return (
    <>
      <Button aria-haspopup="dialog" variant="secondary" onClick={() => dialogRef.current?.showModal()}>
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-surface p-6 text-foreground shadow-xl"
      >
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        <div className="mt-4">{children}</div>
        <form method="dialog" className="mt-6 flex justify-end">
          <Button type="submit">Закрыть</Button>
        </form>
      </dialog>
    </>
  );
}
