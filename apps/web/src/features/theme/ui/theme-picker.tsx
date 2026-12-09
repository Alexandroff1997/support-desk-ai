'use client';

import { type ChangeEvent, useSyncExternalStore } from 'react';
import { parseTheme, themeCookieName, type Theme } from '../model/theme-cookie';

type ThemePickerProps = {
  initialTheme: Theme;
};

function subscribeTheme(listener: () => void) {
  window.addEventListener('support-theme-change', listener);
  return () => window.removeEventListener('support-theme-change', listener);
}

export function ThemePicker({ initialTheme }: ThemePickerProps) {
  const theme = useSyncExternalStore(subscribeTheme,
    () => parseTheme(document.documentElement.dataset.theme ?? initialTheme),
    () => initialTheme,
  );

  function handleThemeChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextTheme = parseTheme(event.currentTarget.value);
    document.documentElement.dataset.theme = nextTheme;

    window.dispatchEvent(new Event('support-theme-change'));

    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${themeCookieName}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }

  return (
    <label className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
      <span className="sr-only sm:not-sr-only">Тема</span>
      <select
        className="min-h-11 min-w-11 cursor-pointer rounded-full border border-control-border bg-surface px-3 text-foreground"
        onChange={handleThemeChange}
        value={theme}
      >
        <option value="light">Светлая</option>
        <option value="dark">Тёмная</option>
        <option value="system">Системная</option>
      </select>
    </label>
  );
}
