import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));
vi.mock('../../src/entities/session/api/get-me.server', () => ({ getServerSession }));
import ErrorPage from '../../src/app/error';
import NotFound from '../../src/app/not-found';
import Loading from '../../src/app/demo/loading';

afterEach(() => { vi.unstubAllGlobals(); });

it('announces a pending ticket and offers retry on a route error', () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { reload });
  const { rerender } = render(<Loading />);
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем заявку');
  rerender(<ErrorPage />);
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

it('returns a guest from a missing page to the demo with a matching label', async () => {
  getServerSession.mockResolvedValue(null);
  render(await NotFound());
  expect(screen.getByRole('link', { name: 'Вернуться к демо-обращению' })).toHaveAttribute('href', '/');
});
