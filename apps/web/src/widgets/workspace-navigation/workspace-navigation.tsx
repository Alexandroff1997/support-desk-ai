'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { ThemePicker } from '../../features/theme/ui/theme-picker';
import { AppBrand } from '../../shared/ui/app-brand';
import { Icon } from '../../shared/ui/icon';
import './workspace-navigation.css';

type WorkspaceNavigationProps = {
  ticketList: ReactNode;
  listLink: { href: string; label: string };
  roleLink: { href: string; label: string };
  theme: Theme;
  ticketDetails: ReactNode;
};

let focusMenuOnNavigation = false;

export function WorkspaceNavigation({ ticketList, listLink, roleLink, theme, ticketDetails }: WorkspaceNavigationProps) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);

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
        <Link href="/" aria-label="Главная" title="Главная"><Icon name="home" /></Link>
        <Link href={listLink.href} aria-label="Диалоги" title="Диалоги" aria-current="page"><Icon name="chat" /></Link>
        <Link href={listLink.href} aria-label="Заявки" title={listLink.label}><Icon name="ticket" /></Link>
        <button type="button" aria-label="Клиенты" title="Раздел клиентов недоступен в демо" disabled><Icon name="users" /></button>
        <button type="button" aria-label="Настройки" title="Настройки" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}><Icon name="settings" /></button>
      </nav>
      <aside className="workspace-sidebar" aria-label="Навигация по диалогам">
        <AppBrand />
        <button type="button" className="workspace-new-dialog" disabled title="Создание диалогов недоступно в демо">
          <Icon name="compose" />Новый диалог
        </button>
        <h2>Недавние</h2>
        <div className="workspace-ticket-list">{ticketList}</div>
        <Link href="/login" className="workspace-session-link"><Icon name="user" />Войти</Link>
      </aside>
      <header className="workspace-mobile-header">
        <AppBrand />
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
          <nav aria-label="Разделы">
            <Link href="/">Главная</Link>
            <Link href={listLink.href}>{listLink.label}</Link>
            <Link href={roleLink.href}>{roleLink.label}</Link>
            <Link href="/login">Войти</Link>
            <div onClick={() => dialog.current?.close()}>{ticketDetails}</div>
          </nav>
          <h2>Недавние</h2>
          {ticketList}
        </div>
        <ThemePicker initialTheme={theme} />
      </dialog>
    </>
  );
}
