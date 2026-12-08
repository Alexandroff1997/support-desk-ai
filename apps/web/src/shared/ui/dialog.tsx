'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from './button';

type DialogProps = {
  title: string;
  triggerLabel: string;
  children: ReactNode;
  inlinePanel?: { mediaQuery: string; focusId: string };
};

function containTabFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;

  const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [tabindex]',
  )).filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
  const first = focusable.at(0);
  const last = focusable.at(-1);
  const boundary = event.shiftKey ? first : last;

  if (document.activeElement === boundary) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

export function Dialog({ title, triggerLabel, children, inlinePanel }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const inlineQuery = inlinePanel?.mediaQuery;

  useEffect(() => {
    if (!inlineQuery) return;

    const media = window.matchMedia(inlineQuery);
    const closeInWideLayout = () => {
      if (media.matches && dialogRef.current?.open) dialogRef.current.close();
    };
    media.addEventListener('change', closeInWideLayout);
    return () => media.removeEventListener('change', closeInWideLayout);
  }, [inlineQuery]);

  function restoreFocus() {
    if (triggerRef.current?.getClientRects().length) {
      triggerRef.current.focus();
    } else if (inlinePanel) {
      document.getElementById(inlinePanel.focusId)?.focus();
    }
  }

  return (
    <>
      <Button ref={triggerRef} aria-haspopup="dialog" variant="secondary" onClick={() => dialogRef.current?.showModal()}>
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={restoreFocus}
        onKeyDown={containTabFocus}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-surface p-5 text-foreground shadow-xl sm:p-6"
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
