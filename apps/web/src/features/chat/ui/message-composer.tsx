'use client';

import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Icon } from '../../../shared/ui/icon';
import './composer.css';

export type MessageComposerDraft = { text: string; source?: string };

type MessageComposerProps = {
  draft?: MessageComposerDraft | null;
};

export function MessageComposer({ draft }: MessageComposerProps) {
  const draftContentId = useId();
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resizeTextarea = (element: HTMLTextAreaElement) => {
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setValue(event.currentTarget.value);
    resizeTextarea(event.currentTarget);
    setNotice('');
  };

  const insertDraft = () => {
    if (!draft?.text || !textareaRef.current) return;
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
    setValue(next);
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

  const handleSubmit = () => {
    if (!value.trim()) return;
    setNotice('Отправка недоступна в этой демонстрации. Текст и выбранные файлы сохранены.');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) return;
    event.preventDefault();
    handleSubmit();
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files ?? []);
    if (selected.length) {
      setFiles((current) => [...current, ...selected]);
      setNotice(`Выбрано файлов: ${selected.length}. Их передача недоступна в этой демонстрации.`);
    }
    event.currentTarget.value = '';
  };

  return (
    <div className="message-composer">
      {draft === null && <p className="ai-draft-empty">Черновика пока нет</p>}
      {draft?.text && (
        <section className="ai-draft" aria-label="ИИ-черновик">
          <div className="ai-draft__heading">
            <Icon name="rabbit" aria-hidden="true" />
            <span className="ai-draft__title">ИИ-черновик</span>
            {draft.source && <span className="ai-draft__source">Источник: {draft.source}</span>}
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
            <p className="ai-draft__text">{draft.text}</p>
            <button className="ai-draft__insert" type="button" onClick={insertDraft}>
              <span className="ai-draft__arrow"><Icon name="arrowRight" aria-hidden="true" /></span>
              <span>Вставить в ответ</span>
            </button>
          </div>
        </section>
      )}

      <div className="composer-capsule">
        <input
          ref={fileInputRef}
          hidden
          type="file"
          multiple
          aria-label="Выбрать вложения"
          onChange={handleFiles}
        />
        <button
          className="composer-attachment"
          type="button"
          aria-label="Добавить вложение"
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon className="composer-attachment__paperclip" name="paperclip" aria-hidden="true" />
          <Icon className="composer-attachment__plus" name="plus" aria-hidden="true" />
        </button>
        <textarea
          ref={textareaRef}
          aria-label="Сообщение"
          rows={1}
          maxLength={4000}
          placeholder="Введите сообщение…"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
        <button
          className="composer-send"
          type="button"
          aria-label="Отправить сообщение"
          disabled={!value.trim()}
          onClick={handleSubmit}
        >
          <Icon name="send" aria-hidden="true" />
        </button>
      </div>
      {files.length > 0 && (
        <ul className="composer-files" aria-label="Выбранные вложения">
          {files.map((file, index) => (
            <li key={`${file.name}-${file.lastModified}-${index}`}>
              <span>{file.name}</span>
              <button type="button" aria-label={`Удалить вложение ${file.name}`} onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                Удалить
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="composer-note" role="status" aria-live="polite">{notice}</p>
    </div>
  );
}
