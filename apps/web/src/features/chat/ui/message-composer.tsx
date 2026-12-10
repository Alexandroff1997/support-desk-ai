'use client';

import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Icon } from '../../../shared/ui/icon';
import './composer.css';

export type MessageComposerDraft = { text: string; source?: string };

export type MessageComposerProps = {
  draft?: MessageComposerDraft;
  draftNotice?: string;
  onRefreshDraft?: () => void;
  readOnlyReason?: string;
  deliveryNotice?: string;
  onShowFailed?: () => void;
  onSend: (text: string) => Promise<'blocked' | 'blocked-volatile' | void>;
};

export function MessageComposer({ draft, draftNotice, onRefreshDraft, readOnlyReason, deliveryNotice, onShowFailed, onSend }: MessageComposerProps) {
  const draftContentId = useId();
  const noticeId = useId();
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(false);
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

  const insertDraft = () => {
    if (readOnlyReason || !draft?.text || !textareaRef.current) return;
    const field = textareaRef.current;
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? start;
    const available = 4000 - (value.length - (end - start));
    if (available <= 0) {
      setNotice('Нельзя вставить черновик: достигнут лимит 4000 символов.');
      return;
    }
    const inserted = draft.text.slice(0, available);
    const next = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
    updateInput(next);
    setNotice(inserted.length < draft.text.length
      ? 'Черновик вставлен частично: действует лимит 4000 символов. Исходный текст ответа сохранён.'
      : 'Черновик вставлен в ответ. Отправьте его отдельным действием.');
    requestAnimationFrame(() => {
      field.focus();
      const position = start + inserted.length;
      field.setSelectionRange(position, position);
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
    <div className="message-composer">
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
        <section className="ai-draft" aria-label="ИИ-черновик">
          <div className="ai-draft__heading">
            <Icon name="rabbit" aria-hidden="true" />
            <span className="ai-draft__title">ИИ-черновик</span>
          </div>
          <button
            className="ai-draft__toggle"
            type="button"
            aria-expanded={expanded}
            aria-controls={draftContentId}
            onClick={() => setExpanded((open) => !open)}
          >
            <Icon name="rabbit" aria-hidden="true" />
            <span className="ai-draft__title">ИИ-черновик</span>
            <Icon className="ai-draft__chevron" name="chevron" aria-hidden="true" />
          </button>
          <div id={draftContentId} className={`ai-draft__content${expanded ? ' is-expanded' : ''}`}>
            {draft.source && <span className="ai-draft__source">Источник: {draft.source}</span>}
            <p className="ai-draft__text">{draft.text}</p>
            <button className="ai-draft__insert" type="button" onClick={insertDraft}>
              <span className="ai-draft__arrow"><Icon name="arrowRight" aria-hidden="true" /></span>
              <span>Вставить в ответ</span>
            </button>
          </div>
        </section>
      )}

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
      <p id={noticeId} className="composer-note" role="status" aria-live="polite">
        {readOnlyReason && <span className={value ? 'block' : 'sr-only'}>{readOnlyReason}</span>}
        {notice && <span className="block">{notice}</span>}
        {deliveryNotice && <span className="block">{deliveryNotice}</span>}
      </p>
      {onShowFailed && (
        <button className="app-action mx-2 self-start bg-selection" type="button" onClick={onShowFailed}>
          К неотправленному сообщению
        </button>
      )}
    </div>
  );
}
