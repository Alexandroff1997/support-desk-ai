'use client';

import type { DraftCitation } from '@support-desk/contracts';
import { useId, useRef, useState } from 'react';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';

export type AssistantDraft = {
  id?: string;
  text: string;
  citations?: DraftCitation[];
  category?: string;
  needsHuman?: boolean;
  stale?: boolean;
};

export function AssistantDraftPanel({ draft, hasAnswer, onInsert }: {
  draft: AssistantDraft;
  hasAnswer: boolean;
  onInsert: (text: string) => void;
}) {
  const dialogId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [replaceDraft, setReplaceDraft] = useState<string>();
  const version = draft.id ?? draft.text;
  const confirmReplace = !draft.stale && replaceDraft === version;

  function closeDialog() {
    if (dialog.current?.open) dialog.current.close();
  }

  function insert() {
    if (draft.stale) return;
    if (hasAnswer && !confirmReplace) {
      setReplaceDraft(version);
      return;
    }
    closeDialog();
    setReplaceDraft(undefined);
    onInsert(draft.text);
  }

  const content = (
    <>
      {(draft.category || draft.needsHuman || draft.stale) && (
        <ul className="ai-draft__meta">
          {draft.category && <li>Категория заявки: {draft.category}</li>}
          {draft.needsHuman && <li>Нужна проверка оператора</li>}
          {draft.stale && <li className="text-error" role="status">Черновик устарел</li>}
        </ul>
      )}
      <p className="ai-draft__text">{draft.text}</p>
      {!!draft.citations?.length && (
        <details className="ai-draft__source" open={open || undefined}>
          <summary>Источники</summary>
          <ul>
            {draft.citations.map(({ sourceId, title, excerpt }) => (
              <li key={sourceId}>
                <strong>{title}</strong>
                {excerpt && <p>{excerpt}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="ai-draft__actions">
        {confirmReplace ? (
          <>
            <p className="text-sm" role="status">Заменить набранный ответ черновиком?</p>
            <Button variant="secondary" onClick={() => {
              setReplaceDraft(undefined);
              closeDialog();
            }}>Отмена</Button>
            <Button onClick={insert}>Заменить ответ</Button>
          </>
        ) : (
          <button className="ai-draft__insert" type="button" disabled={draft.stale} onClick={insert}>
            <Icon className="size-5" name="arrowRight" aria-hidden="true" />
            Вставить в ответ
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="ai-draft">
      {!open && (
        <section className="ai-draft__desktop" aria-label="ИИ-черновик">
          <div className="ai-draft__heading"><Icon name="rabbit" aria-hidden="true" />ИИ-черновик</div>
          {content}
        </section>
      )}
      <button
        className="ai-draft__toggle"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => { dialog.current?.showModal(); setOpen(true); }}
      >
        <Icon name="rabbit" aria-hidden="true" />
        ИИ-черновик
        <Icon className="ai-draft__chevron" name="chevron" aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        id={dialogId}
        aria-label="ИИ-черновик"
        className="ai-draft__dialog"
        onClose={() => { setOpen(false); setReplaceDraft(undefined); }}
      >
        {open && (
          <>
            <header className="ai-draft__heading">
              <Icon name="rabbit" aria-hidden="true" />
              ИИ-черновик
              <Button variant="secondary" className="ml-auto" aria-label="Закрыть черновик" onClick={closeDialog}>
                <Icon className="size-5" name="close" aria-hidden="true" />
              </Button>
            </header>
            {content}
          </>
        )}
      </dialog>
    </div>
  );
}
