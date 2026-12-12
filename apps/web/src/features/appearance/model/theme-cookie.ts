export const themeCookieName = 'theme';

export type Theme = 'light' | 'dark' | 'system';

export function parseTheme(value: string | undefined): Theme {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }

  return 'system';
}
