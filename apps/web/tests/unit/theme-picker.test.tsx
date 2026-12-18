import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTheme } from '../../src/features/appearance/model/theme-cookie';
import { ThemePicker } from '../../src/features/appearance/ui/theme-picker';

beforeEach(() => {
  document.documentElement.removeAttribute('data-theme');
  document.cookie = 'theme=; Max-Age=0; Path=/';
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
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
  render(<ThemePicker quick initialTheme="system" />);

  const picker = screen.getByRole('button', { name: 'Тёмная тема' });
  await user.click(picker);

  expect(picker).toHaveAttribute('aria-pressed', 'true');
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
    render(<ThemePicker quick initialTheme="light" />);
    await user.click(screen.getByRole('button', { name: 'Тёмная тема' }));

    expect(cookieSetter).toHaveBeenCalledWith(
      'theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
  } finally {
    cookieSetter.mockRestore();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  }
});

it('keeps the selected theme synchronized across navigation controls', async () => {
  const user = userEvent.setup();
  render(<><ThemePicker quick initialTheme="system" /><ThemePicker quick initialTheme="system" /></>);
  const [first, second] = screen.getAllByRole('button', { name: 'Тёмная тема' });
  await user.click(first);
  expect(second).toHaveAttribute('aria-pressed', 'true');
  await user.click(second);
  expect(first).toHaveAttribute('aria-pressed', 'false');
  expect(document.cookie).toContain('theme=light');
});

it('switches a dark system preference to light on the first click', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  const user = userEvent.setup();
  render(<ThemePicker quick initialTheme="system" />);
  const toggle = screen.getByRole('button', { name: 'Тёмная тема' });
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await user.click(toggle);
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(document.cookie).toContain('theme=light');
});

it('restores the system theme and fixes the effective theme when system mode is turned off', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  const user = userEvent.setup();
  render(<ThemePicker initialTheme="light" />);

  const systemToggle = screen.getByRole('button', { name: 'Системная тема' });
  expect(systemToggle).toHaveAttribute('title', 'Следовать системной теме');
  await user.click(systemToggle);

  expect(systemToggle).toHaveAttribute('aria-pressed', 'true');
  expect(document.documentElement).toHaveAttribute('data-theme', 'system');
  expect(document.cookie).toContain('theme=system');

  await user.click(systemToggle);

  expect(systemToggle).toHaveAttribute('aria-pressed', 'false');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(document.cookie).toContain('theme=dark');
});
