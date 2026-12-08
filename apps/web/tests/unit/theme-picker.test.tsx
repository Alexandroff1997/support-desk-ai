import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTheme } from '../../src/features/theme/model/theme-cookie';
import { ThemePicker } from '../../src/features/theme/ui/theme-picker';

beforeEach(() => {
  document.documentElement.removeAttribute('data-theme');
  document.cookie = 'theme=; Max-Age=0; Path=/';
});

describe('parseTheme', () => {
  it.each(['light', 'dark', 'system'] as const)('accepts %s', (value) => {
    expect(parseTheme(value)).toBe(value);
  });

  it.each([undefined, '', 'LIGHT', 'blue', 'system; Secure'])('falls back to system for %s', (value) => {
    expect(parseTheme(value)).toBe('system');
  });
});

it('updates the selected theme, document attribute, and persistent cookie', async () => {
  const user = userEvent.setup();
  render(<ThemePicker initialTheme="system" />);

  const picker = screen.getByRole('combobox', { name: 'Тема' });
  await user.selectOptions(picker, 'dark');

  expect(picker).toHaveValue('dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(document.cookie).toContain('theme=dark');
});

it('marks the cookie Secure on HTTPS', async () => {
  const originalLocation = window.location;
  const cookieSetter = vi.spyOn(Document.prototype, 'cookie', 'set');
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new URL('https://example.test/'),
  });

  try {
    const user = userEvent.setup();
    render(<ThemePicker initialTheme="light" />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Тема' }), 'system');

    expect(cookieSetter).toHaveBeenCalledWith(
      'theme=system; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
  } finally {
    cookieSetter.mockRestore();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  }
});

it('keeps the selected theme synchronized across navigation controls', async () => {
  const user = userEvent.setup();
  render(<><ThemePicker initialTheme="system" /><ThemePicker initialTheme="system" /></>);
  const [first, second] = screen.getAllByRole('combobox');
  await user.selectOptions(first, 'dark');
  expect(second).toHaveValue('dark');
});
