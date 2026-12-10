'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from './button';

type DialogProps = {
  title: string;
  triggerLabel: string;
  triggerClassName?: string;
  children: ReactNode;
  disabled?: boolean;
  confirm?: { label: string; onConfirm: () => void };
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

export function Dialog({ title, triggerLabel, triggerClassName, children, disabled, confirm, inlinePanel }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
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
      <Button ref={triggerRef} className={triggerClassName} disabled={disabled} aria-haspopup="dialog" variant="secondary" onClick={() => dialogRef.current?.showModal()}>
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={confirm ? descriptionId : undefined}
        onClose={restoreFocus}
        onKeyDown={containTabFocus}
        className="app-panel m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-5 text-foreground shadow-xl sm:p-6"
      >
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        <div id={descriptionId} className="mt-4">{children}</div>
        <form method="dialog" className="mt-6 flex flex-wrap justify-end gap-2">
          {confirm ? (
            <>
              <Button type="submit" variant="secondary">Отмена</Button>
              <Button disabled={disabled} onClick={() => {
                dialogRef.current?.close();
                confirm.onConfirm();
              }}>
                {confirm.label}
              </Button>
            </>
          ) : <Button type="submit">Закрыть</Button>}
        </form>
      </dialog>
    </>
  );
}
