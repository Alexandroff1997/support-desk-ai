'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { AppearanceControls } from '../../features/theme/ui/appearance-controls';
import { AppBrand } from '../../shared/ui/app-brand';
import { Icon } from '../../shared/ui/icon';
import './workspace-navigation.css';

type WorkspaceNavigationProps = {
  ticketList: ReactNode;
  listLink: { href: string; label: string };
  newTicketHref?: string;
  sessionAction: ReactNode;
  theme: Theme;
  ticketDetails: ReactNode;
};

let focusMenuOnNavigation = false;

export function WorkspaceNavigation({ ticketList, listLink, theme, ticketDetails, newTicketHref, sessionAction }: WorkspaceNavigationProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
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
        <button type="button" aria-label="Настройки" title="Настройки" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}><Icon name="settings" /></button>
      </nav>
      <aside className="workspace-sidebar" aria-label="Навигация по диалогам">
        <AppBrand />
        {newTicketHref && (
          <Link href={newTicketHref} className="workspace-new-dialog"><Icon name="compose" />Новая заявка</Link>
        )}
        <h2>Недавние</h2>
        <div className="workspace-ticket-list">{ticketList}</div>
        <div className="workspace-appearance"><AppearanceControls initialTheme={theme} /></div>
        <div className="workspace-session-link">{sessionAction}</div>
      </aside>
      <header className="workspace-mobile-header">
        <AppBrand />
        <AppearanceControls initialTheme={theme} />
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
            <Link href={listLink.href}>{listLink.label}</Link>
            {newTicketHref && <Link href={newTicketHref}>Новая заявка</Link>}
            <div onClick={() => dialog.current?.close()}>{ticketDetails}</div>
          </nav>
          <h2>Недавние</h2>
          {ticketList}
        </div>
        <AppearanceControls initialTheme={theme} />
        <div className="mt-4 px-3">{sessionAction}</div>
      </dialog>
    </>
  );
}
