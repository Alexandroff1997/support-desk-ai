'use client';

import Link from 'next/link';
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from '../../shared/ui/icon';
import './workspace-navigation.css';

type WorkspaceNavigationProps = {
  ticketList: ReactNode;
  listLink: { href: string; label: string };
  newTicketHref?: string;
  isOperator?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

let focusMenuOnNavigation = false;

export function WorkspaceNavigation({ ticketList, listLink, newTicketHref, isOperator, searchValue = '', onSearchChange = () => {} }: WorkspaceNavigationProps) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focusMenuOnNavigation) {
      mobileTrigger.current?.focus();
      focusMenuOnNavigation = false;
    }
  }, []);

  function openMenu(event: MouseEvent<HTMLButtonElement>) {
    // WebKit does not focus a clicked button. Give the native dialog a return target.
    event.currentTarget.focus();
    dialog.current?.showModal();
    setOpen(true);
  }

  const list = (
    <>
      <div className="workspace-list-heading">
        <h2>{isOperator ? 'Заявки' : <Link href="/tickets">Мои заявки</Link>}</h2>
        {newTicketHref && (
          <Link href={newTicketHref} className="workspace-new-dialog" aria-label="Новая заявка" title="Новая заявка">
            <Icon name="compose" />
          </Link>
        )}
      </div>
      {isOperator && (
        <nav className="workspace-section-nav" aria-label="Разделы заявок">
          <Link href="/desk?scope=mine" aria-current={listLink.href.includes('scope=mine') ? 'location' : undefined}>Назначенные мне</Link>
          <Link href="/desk" aria-current={listLink.href === '/desk' ? 'location' : undefined}>Очередь</Link>
        </nav>
      )}
      <label className="workspace-ticket-search">
        <Icon name="search" />
        <span className="sr-only">Поиск по недавним заявкам</span>
        <input type="search" name="ticket" autoComplete="off" value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)} placeholder="Найти заявку" />
      </label>
      <div className="workspace-ticket-list">{ticketList}</div>
    </>
  );

  return (
    <>
      <aside className="workspace-sidebar" aria-label="Навигация по диалогам">{list}</aside>
      <header className="workspace-mobile-header">
        <button ref={mobileTrigger} type="button" aria-label="Открыть меню" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}>
          <Icon name="menu" />
        </button>
      </header>
      <dialog ref={dialog} className="workspace-menu" aria-label="Меню" onClose={() => setOpen(false)}>
        <div className="workspace-menu-title">
          <strong>Меню</strong>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Закрыть меню"><Icon name="close" /></button>
        </div>
        <div onClick={(event) => {
          const link = (event.target as Element).closest('a');
          if (link) {
            focusMenuOnNavigation = !!link.closest('.recent-tickets') && link.pathname !== location.pathname;
            dialog.current?.close();
          }
        }}>
          {list}
        </div>
      </dialog>
    </>
  );
}
