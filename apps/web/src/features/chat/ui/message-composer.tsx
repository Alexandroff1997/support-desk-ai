'use client';

import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Icon } from '../../../shared/ui/icon';
import { AssistantDraftPanel, type AssistantDraft, type DraftInsertion } from './assistant-draft-panel';
import './composer.css';

export type MessageComposerProps = {
  draft?: AssistantDraft;
  draftNotice?: string;
  onRefreshDraft?: () => void;
  readOnlyReason?: string;
  deliveryNotice?: string;
  deliveryNoticeKey?: string;
  onShowFailed?: () => void;
  onSend: (text: string) => Promise<'blocked' | 'blocked-volatile' | void>;
};

export function MessageComposer({ draft, draftNotice, onRefreshDraft, readOnlyReason, deliveryNotice, deliveryNoticeKey, onShowFailed, onSend }: MessageComposerProps) {
  const noticeId = useId();
  const [value, setValue] = useState('');
  const [notice, setNotice] = useState('');
  const input = useRef({ value: '', revision: 0 });
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = (element: HTMLTextAreaElement) => {
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
  };

  function updateInput(next: string) {
    input.current = { value: next, revision: input.current.revision + 1 };
    setValue(next);
  }

  function resizeAfterRender() {
    requestAnimationFrame(() => {
      if (textareaRef.current) resizeTextarea(textareaRef.current);
    });
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    updateInput(event.currentTarget.value);
    resizeTextarea(event.currentTarget);
    setNotice('');
  };

  const insertDraft = (text: string, mode: DraftInsertion) => {
    if (readOnlyReason || !textareaRef.current) return;
    const field = textareaRef.current;
    const start = mode === 'selection' ? field.selectionStart : 0;
    const end = mode === 'selection' ? field.selectionEnd : value.length;
    const available = field.maxLength - value.length + end - start;
    // Both textarea offsets and the API limit count UTF-16 code units.
    const inserted = text.slice(0, available).replace(/[\uD800-\uDBFF]$/, '');
    if (!inserted) {
      setNotice(`Нет места для черновика. Лимит сообщения — ${field.maxLength} символов.`);
      field.focus();
      return;
    }

    updateInput(value.slice(0, start) + inserted + value.slice(end));
    setNotice(inserted.length < text.length
      ? `Черновик вставлен частично. Лимит сообщения — ${field.maxLength} символов.`
      : 'Черновик вставлен в ответ. Отправьте его отдельным действием.');
    requestAnimationFrame(() => {
      field.focus();
      const caret = start + inserted.length;
      field.setSelectionRange(caret, caret);
      resizeTextarea(field);
    });
  };

  const handleSubmit = async () => {
    const previous = input.current;
    const text = previous.value.trim();
    if (!text || readOnlyReason) return;
    updateInput('');
    resizeAfterRender();
    setNotice('');
    const result = await onSend(previous.value);
    if (result === 'blocked' || result === 'blocked-volatile') {
      if (input.current.revision === previous.revision + 1) {
        updateInput(previous.value);
        resizeAfterRender();
      }
      setNotice(result === 'blocked'
        ? 'Заявка изменилась. Текст сообщения сохранён.'
        : 'Заявка изменилась. Текст доступен в этой вкладке до её обновления.');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) return;
    event.preventDefault();
    handleSubmit();
  };

  return (
    <>
      <div className="composer-extras">
        {!readOnlyReason && draftNotice && (
          <div className="ai-draft-empty flex flex-wrap items-center gap-2">
            <span role="status">{draftNotice}</span>
            {onRefreshDraft && (
              <button className="app-action bg-selection" type="button" onClick={onRefreshDraft}>
                Проверить черновик снова
              </button>
            )}
          </div>
        )}
        {!readOnlyReason && draft?.text && (
          <AssistantDraftPanel draft={draft} hasAnswer={value.length > 0} onInsert={insertDraft} />
        )}
        <p id={noticeId} className="composer-note" role="status" aria-live="polite">
          {readOnlyReason && <span className={value ? 'block' : 'sr-only'}>{readOnlyReason}</span>}
          {notice && <span className="block">{notice}</span>}
          {deliveryNotice && <span key={deliveryNoticeKey} className={deliveryNotice === 'Сообщение отправлено.' ? 'block composer-note-success' : 'block'}>{deliveryNotice}</span>}
        </p>
        {onShowFailed && (
          <button className="app-action mx-2 self-start bg-selection" type="button" onClick={onShowFailed}>
            К неотправленному сообщению
          </button>
        )}
      </div>
      <div className="composer-capsule">
        <textarea
          ref={textareaRef}
          aria-label="Сообщение"
          rows={1}
          maxLength={4000}
          placeholder={readOnlyReason ?? 'Введите сообщение…'}
          disabled={Boolean(readOnlyReason)}
          aria-describedby={noticeId}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
        <button
          className="composer-send"
          type="button"
          aria-label="Отправить сообщение"
          disabled={!value.trim() || Boolean(readOnlyReason)}
          onClick={handleSubmit}
        >
          <Icon name="send" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
