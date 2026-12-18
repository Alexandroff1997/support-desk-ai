'use client';

import type { User } from '@support-desk/contracts';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import type { Theme } from '../../features/appearance/model/theme-cookie';
import { AppearanceControls } from '../../features/appearance/ui/appearance-controls';
import { ThemePicker } from '../../features/appearance/ui/theme-picker';
import { SignOutButton } from '../../features/sign-out/ui/sign-out-button';
import { AppBrand } from '../../shared/ui/app-brand';
import { Icon } from '../../shared/ui/icon';

export function AppHeader({ theme, user }: { theme: Theme; user: User | null }) {
  const pathname = usePathname();
  const chat = /^\/tickets\/[a-f0-9-]{36}$/i.test(pathname);
  const profile = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const initials = user?.displayName?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const settings = user ? 'Профиль и настройки' : 'Настройки';
  const links = user?.role === 'agent' ? [['/desk', 'Рабочий стол']] : [['/help', 'Помощь'], ['/tickets', 'Мои заявки']];

  return (
    <header className="app-header" data-home={pathname === '/help'} data-work={chat || pathname === '/desk' || pathname === '/tickets'}>
      <a className="app-skip" href={chat ? '#ticket-history' : '#main'}>{chat ? 'К переписке' : 'К содержанию'}</a>
      <div className="header-inner">
        <AppBrand />
        {user && (
          <nav aria-label="Основная навигация">
            {links.map(([href, label]) => (
              <Link key={href} href={href} aria-current={pathname === href ? 'page' : chat || pathname === '/tickets/new' ? href !== '/help' && 'location' : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        )}
        <ThemePicker initialTheme={theme} quick />
        <button ref={trigger} className="profile-trigger" type="button" aria-label={initials ? `${initials} — ${settings}` : settings} title={settings}
          aria-haspopup="dialog" onClick={() => profile.current?.showModal()}>
          {initials || <Icon name={user ? 'user' : 'settings'} />}
        </button>
        <dialog ref={profile} className="profile" aria-label={settings} onClose={() => trigger.current?.focus()}>
          <div className="profile-heading">
            <h2>{user?.displayName || settings}</h2>
            <button type="button" className="appearance-button" aria-label="Закрыть настройки" onClick={() => profile.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          {user && <p className="text-muted">{user.email}</p>}
          <AppearanceControls initialTheme={theme} />
          {user && <SignOutButton />}
        </dialog>
      </div>
    </header>
  );
}
