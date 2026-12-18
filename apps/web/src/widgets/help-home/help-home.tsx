'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';
import { Icon } from '../../shared/ui/icon';
import styles from './help-home.module.css';

const answers = [
  { title: 'Сколько занимает доставка?', text: 'Стандартная доставка занимает от 2 до 5 рабочих дней после отправки. Точный срок можно проверить по трек-номеру.', terms: 'доставка срок отправка' },
  { title: 'Где найти трек-номер?', text: 'Трек-номер появляется после передачи посылки перевозчику.', terms: 'отслеживание посылка номер' },
  { title: 'Как вернуть товар?', text: 'Неиспользованный товар можно вернуть в течение 14 дней с момента получения. Для оформления нужен номер заказа.', terms: 'возврат вернуть' },
  { title: 'Когда вернутся деньги?', text: 'После приёмки возврата деньги поступают на исходный способ оплаты в течение 10 рабочих дней.', terms: 'деньги карта возврат срок' },
  { title: 'Что делать, если карта не проходит?', text: 'Если оплата отклонена, проверьте лимит карты и подтверждение в приложении банка. Полные данные карты передавать поддержке не нужно.', terms: 'оплата карта банк' },
  { title: 'Что нужно для гарантии?', text: 'Для проверки гарантии оператору понадобятся номер заказа и описание неисправности.', terms: 'гарантия неисправность сломался' },
  { title: 'Где посмотреть статус заказа?', text: 'Статус заказа доступен в личном кабинете. Если заказ не отображается, оператор может уточнить детали обращения.', terms: 'заказ статус личный кабинет' },
];

const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

export function HelpHome({ firstName }: { firstName?: string }) {
  const [search, setSearch] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const questions = useRef<HTMLDivElement>(null);
  const query = useTicketList('mine');
  const needle = search.trim().toLocaleLowerCase('ru');
  const filtered = answers.filter(({ title, text, terms }) =>
    `${title} ${text} ${terms}`.toLocaleLowerCase('ru').includes(needle));
  const tickets = query.data?.pages[0]?.items.slice(0, 2) ?? [];

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.isComposing ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);

  return (
    <div className={styles.home}>
      <section className={styles.hero} aria-labelledby="help-heading">
        <div className={styles.heroText}>
          <h1 id="help-heading">Чем помочь{firstName && `, ${firstName}`}?</h1>
          <label className={styles.search}>
            <Icon name="search" />
            <input ref={input} type="search" name="question" autoComplete="off" aria-label="Поиск по вопросам"
              placeholder="Найти ответ на вопрос" value={search} onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                const answer = questions.current?.querySelector('details');
                if (answer) {
                  event.preventDefault();
                  answer.open = true;
                  answer.querySelector('summary')?.focus();
                }
              }} />
            <kbd aria-hidden="true">/</kbd>
          </label>
        </div>
        <svg className={styles.art} aria-hidden="true" viewBox="0 0 360 220" fill="none">
          <defs>
            <linearGradient id="violet" x1="120" y1="43" x2="221" y2="184" gradientUnits="userSpaceOnUse">
              <stop stopColor="var(--art-top)" /><stop offset="1" stopColor="var(--art-base)" />
            </linearGradient>
            <path id="balloon" d="M181 40c-48 0-82 29-82 70 0 21 9 38 25 51l-6 24c-1 4 2 6 6 4l29-14c8 2 18 3 28 3 48 0 81-28 81-69s-33-69-81-69Z" />
            <clipPath id="inside"><use href="#balloon" /></clipPath>
            <path id="arc" d="M28 110a152 49 0 0 0 304 0" transform="rotate(-22 180 110)" />
          </defs>
          <ellipse cx="180" cy="110" rx="152" ry="49" transform="rotate(-22 180 110)" stroke="var(--orbit-line)" strokeWidth="2" />
          <use href="#balloon" fill="url(#violet)" />
          <g fill="#fff">
            <circle cx="148" cy="105" r="8" /><circle cx="180" cy="105" r="8" /><circle cx="212" cy="105" r="8" />
          </g>
          <use href="#arc" stroke="var(--orbit-line)" strokeWidth="2" />
          <use href="#arc" clipPath="url(#inside)" stroke="#fff" strokeOpacity=".82" strokeWidth="2" />
          <circle cx="296" cy="99" r="10" fill="var(--art-base)" />
        </svg>
      </section>
      <div className={styles.columns} data-searching={!!needle}>
        <section aria-labelledby="questions-heading" className={styles.questions}>
          <h2 id="questions-heading">Частые вопросы</h2>
          <p role="status" className="sr-only">{needle && `Результатов поиска — ${filtered.length}`}</p>
          <div ref={questions} className={styles.answers}>
            {filtered.map(({ title, text }) => (
              <details key={title} name="faq">
                <summary>{title}<Icon name="chevron" /></summary>
                <p>{text}</p>
              </details>
            ))}
            {!filtered.length && <p>Ничего не нашли. Попробуйте другое слово или напишите в поддержку.</p>}
          </div>
        </section>
        <aside className={styles.recent} aria-labelledby="recent-heading">
          <div className={styles.line}>
            <h2 id="recent-heading">Мои заявки</h2>
            <Link aria-label="Все заявки" href="/tickets">Все<Icon name="chevron" /></Link>
          </div>
          {query.isPending && <div role="status" className="ticket-skeleton">Загружаем заявки…</div>}
          {query.isError && <p role="alert">Не удалось загрузить заявки. <button onClick={() => void query.refetch()}>Повторить</button></p>}
          {query.isSuccess && !tickets.length && <p>Заявок пока нет.</p>}
          {tickets.map(ticket => (
            <Link key={ticket.id} href={`/tickets/${ticket.id}`} className={styles.row}>
              <span>
                <b>{ticket.subject}</b>
                <span className={styles.meta}>
                  <TicketStatus status={ticket.status} />
                  <time dateTime={ticket.updatedAt}>{time.format(new Date(ticket.updatedAt))}</time>
                </span>
              </span>
              <Icon name="chevron" />
            </Link>
          ))}
          <Link className={styles.newTicket} href="/tickets/new"><Icon name="chat" />Написать в поддержку</Link>
        </aside>
      </div>
    </div>
  );
}
