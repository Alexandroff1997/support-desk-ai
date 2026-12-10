import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));
vi.mock('../../src/entities/session/api/get-me.server', () => ({ getServerSession }));
import ErrorPage from '../../src/app/error';
import NotFound from '../../src/app/not-found';

afterEach(() => { vi.unstubAllGlobals(); });

it('offers retry on a route error', () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { reload });
  render(<ErrorPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(reload).toHaveBeenCalledOnce();
});

it('returns an authenticated customer from a missing page to the customer list', async () => {
  getServerSession.mockResolvedValue({ role: 'customer' });
  render(await NotFound());
  expect(screen.getByRole('link', { name: 'К рабочему списку' })).toHaveAttribute('href', '/tickets');
  expect(screen.queryByRole('link', { name: 'Войти' })).not.toBeInTheDocument();
});

it('returns an authenticated operator from a missing page to the operator queue', async () => {
  getServerSession.mockResolvedValue({ role: 'agent' });
  render(await NotFound());
  expect(screen.getByRole('link', { name: 'К рабочему списку' })).toHaveAttribute('href', '/desk');
});

it('offers login to a guest on a missing page', async () => {
  getServerSession.mockResolvedValue(null);
  render(await NotFound());
  expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
});
