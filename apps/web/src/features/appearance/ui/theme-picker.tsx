'use client';

import { useSyncExternalStore } from 'react';
import { Icon } from '../../../shared/ui/icon';
import { parseTheme, themeCookieName, type Theme } from '../model/theme-cookie';

type ThemePickerProps = {
  initialTheme: Theme;
  quick?: boolean;
};

function subscribeTheme(listener: () => void) {
  window.addEventListener('support-theme-change', listener);
  return () => window.removeEventListener('support-theme-change', listener);
}

function subscribeSystemTheme(listener: () => void) {
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  preference.addEventListener('change', listener);
  return () => preference.removeEventListener('change', listener);
}

function getSystemTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function getServerSystemTheme() {
  return false;
}

function saveTheme(nextTheme: Theme) {
  document.documentElement.dataset.theme = nextTheme;

  window.dispatchEvent(new Event('support-theme-change'));

  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${themeCookieName}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function ThemePicker({ initialTheme, quick }: ThemePickerProps) {
  const theme = useSyncExternalStore(subscribeTheme,
    () => parseTheme(document.documentElement.dataset.theme ?? initialTheme),
    () => initialTheme,
  );
  const systemDark = useSyncExternalStore(subscribeSystemTheme, getSystemTheme, getServerSystemTheme);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);

  function handleThemeChange() {
    saveTheme(dark ? 'light' : 'dark');
  }

  function handleSystemThemeChange() {
    saveTheme(theme === 'system' ? (dark ? 'dark' : 'light') : 'system');
  }

  if (quick) return (
    <button
      type="button"
      className="appearance-button theme-toggle"
      aria-label="Тёмная тема"
      aria-pressed={dark}
      title={dark ? 'Включить светлую тему' : 'Включить тёмную тему'}
      onClick={handleThemeChange}
    >
      <Icon name="sun" className="theme-toggle__sun" />
      <Icon name="moon" className="theme-toggle__moon" />
    </button>
  );

  return (
    <div className="theme-options" role="group" aria-label="Тема">
      {(['light', 'dark'] as const).map(mode => (
        <button key={mode} type="button" className="appearance-button"
          aria-pressed={theme === mode} aria-label={mode === 'light' ? 'Светлая тема' : 'Тёмная тема'}
          onClick={() => saveTheme(mode)}>
          <Icon name={mode === 'light' ? 'sun' : 'moon'} />
        </button>
      ))}
      <button
        type="button"
        className="appearance-button system-theme-toggle"
        aria-label="Системная тема"
        aria-pressed={theme === 'system'}
        title={theme === 'system' ? 'Закрепить текущую тему' : 'Следовать системной теме'}
        onClick={handleSystemThemeChange}
      >
        <Icon name="monitor" />
      </button>
    </div>
  );
}
