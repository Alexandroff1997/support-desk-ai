'use client';

import type { DraftCitation } from '@support-desk/contracts';
import { useId, useRef, useState } from 'react';
import { categoryLabel } from '../../../entities/ticket/model/category-label';
import { Button } from '../../../shared/ui/button';
import { Icon } from '../../../shared/ui/icon';

export type DraftInsertion = 'selection' | 'replace';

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
  onInsert: (text: string, mode: DraftInsertion) => void;
}) {
  const dialogId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<string>();
  const version = draft.id ?? draft.text;
  const choosingInsertion = hasAnswer && !draft.stale && pendingDraft === version;

  function closeDialog() {
    if (dialog.current?.open) dialog.current.close();
  }

  function insert(mode: DraftInsertion) {
    if (draft.stale) return;
    closeDialog();
    setPendingDraft(undefined);
    onInsert(draft.text, mode);
  }

  const content = (
    <>
      {(draft.category || draft.needsHuman || draft.stale) && (
        <ul className="ai-draft__meta">
          {draft.category && <li>Категория заявки: {categoryLabel(draft.category)}</li>}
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
        {choosingInsertion ? (
          <>
            <p className="text-sm" role="status">Как вставить черновик?</p>
            <Button onClick={() => insert('selection')}>Вставить у курсора</Button>
            <Button variant="secondary" onClick={() => insert('replace')}>Заменить ответ</Button>
            <Button variant="secondary" onClick={() => {
              setPendingDraft(undefined);
              closeDialog();
            }}>Отмена</Button>
          </>
        ) : (
          <button className="ai-draft__insert" type="button" disabled={draft.stale}
            onClick={() => hasAnswer ? setPendingDraft(version) : insert('replace')}>
            <Icon className="size-5" name="arrowRight" aria-hidden="true" />
            Вставить в ответ
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="ai-draft" onKeyDown={(event) => {
      if (event.key !== 'Escape' || open) return;
      setPendingDraft(undefined);
      setCollapsed(true);
      event.currentTarget.querySelector<HTMLButtonElement>('.ai-draft__heading')?.focus();
    }}>
      {!open && (
        <section className="ai-draft__desktop" aria-label="ИИ-черновик">
          <button type="button" className="ai-draft__heading" aria-expanded={!collapsed}
            onClick={() => { setCollapsed(!collapsed); setPendingDraft(undefined); }}>
            <span className="ai-mark">ИИ</span>Черновик ответа
            <span className="ai-draft__private">Только вам</span>
            <Icon name="chevron" />
          </button>
          {!collapsed && content}
        </section>
      )}
      <button
        className="ai-draft__toggle"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={(event) => {
          event.currentTarget.focus();
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <Icon name="orbit" className="ai-mark" />
        ИИ-черновик
        <span className={draft.stale ? 'text-error' : 'ai-draft__private'}>{draft.stale ? 'Устарел' : 'Только вам'}</span>
        <Icon className="ai-draft__chevron" name="chevron" aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        id={dialogId}
        aria-label="ИИ-черновик"
        className="ai-draft__dialog"
        onClose={() => { setOpen(false); setPendingDraft(undefined); }}
      >
        {open && (
          <>
            <header className="ai-draft__heading">
              <span className="ai-mark">ИИ</span>
              Черновик ответа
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
