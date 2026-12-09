'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { ThemePicker } from '../../features/theme/ui/theme-picker';
import { AppBrand } from '../../shared/ui/app-brand';
import { Icon } from '../../shared/ui/icon';
import './workspace-navigation.css';

type WorkspaceNavigationProps = {
  ticketList: ReactNode;
  listLink: { href: string; label: string };
  roleLink?: { href: string; label: string };
  newTicketHref?: string;
  sessionAction?: ReactNode;
  theme: Theme;
  ticketDetails: ReactNode;
};

let focusMenuOnNavigation = false;

export function WorkspaceNavigation({ ticketList, listLink, roleLink, theme, ticketDetails, newTicketHref, sessionAction }: WorkspaceNavigationProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const homeHref = sessionAction ? listLink.href : '/';
  const listPath = listLink.href.split(/[?#]/, 1)[0];

  useEffect(() => {
    if (focusMenuOnNavigation) {
      mobileTrigger.current?.focus();
      focusMenuOnNavigation = false;
    }
  }, []);

  function openMenu() {
    dialog.current?.showModal();
    setOpen(true);
  }

  return (
    <>
      <nav className="workspace-rail" aria-label="Основная навигация">
        <Link href={listLink.href} aria-label={listLink.label} title={listLink.label} aria-current={pathname === listPath ? 'page' : undefined}><Icon name="ticket" /></Link>
        {!sessionAction && <button type="button" aria-label="Клиенты" title="Раздел клиентов недоступен в демо" disabled><Icon name="users" /></button>}
        <button type="button" aria-label="Настройки" title="Настройки" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}><Icon name="settings" /></button>
      </nav>
      <aside className="workspace-sidebar" aria-label="Навигация по диалогам">
        <AppBrand href={homeHref} />
        {newTicketHref ? (
          <Link href={newTicketHref} className="workspace-new-dialog"><Icon name="compose" />Новая заявка</Link>
        ) : !sessionAction && (
          <button type="button" className="workspace-new-dialog" disabled title="Создание диалогов недоступно в демо">
            <Icon name="compose" />Новый диалог
          </button>
        )}
        <h2>Недавние</h2>
        <div className="workspace-ticket-list">{ticketList}</div>
        {sessionAction ? <div className="workspace-session-link">{sessionAction}</div> : <Link href="/login" className="workspace-session-link"><Icon name="user" />Войти</Link>}
      </aside>
      <header className="workspace-mobile-header">
        <AppBrand href={homeHref} />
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
          const viewButton = (event.target as Element).closest('[data-workspace-view]');
          if (link || viewButton) {
            focusMenuOnNavigation = !!link?.closest('.recent-tickets') && link?.pathname !== location.pathname;
            dialog.current?.close();
          }
        }}>
          <nav aria-label="Разделы">
            {!sessionAction && <Link href={homeHref}>Главная</Link>}
            <Link href={listLink.href}>{listLink.label}</Link>
            {roleLink && <Link href={roleLink.href}>{roleLink.label}</Link>}
            {newTicketHref && <Link href={newTicketHref}>Новая заявка</Link>}
            {!sessionAction && <Link href="/login">Войти</Link>}
            <div onClick={() => dialog.current?.close()}>{ticketDetails}</div>
          </nav>
          <h2>Недавние</h2>
          {ticketList}
        </div>
        <ThemePicker initialTheme={theme} />
        {sessionAction && <div className="mt-4 px-3">{sessionAction}</div>}
      </dialog>
    </>
  );
}
