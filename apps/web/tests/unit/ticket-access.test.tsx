import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import TicketPage from '../../src/app/(protected)/tickets/[id]/page';
import { ApiError } from '../../src/shared/api/api-error';

const { requireSession, serverClient } = vi.hoisted(() => ({ requireSession: vi.fn(), serverClient: vi.fn() }));
vi.mock('../../src/entities/session/api/get-me.server', () => ({ requireSession }));
vi.mock('../../src/shared/api/server-client', () => ({ serverClient }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'test-session' }) }) }));
vi.mock('../../src/widgets/ticket-workspace/live-ticket-workspace', () => ({ LiveTicketWorkspace: () => null }));

it.each([['customer', '/tickets'], ['agent', '/desk']])('a forbidden conversation offers the %s a safe return to their list', async (role, href) => {
  requireSession.mockResolvedValue({ role });
  serverClient.mockRejectedValue(new ApiError('HTTP_ERROR', 403, 'Forbidden'));
  render(await TicketPage({
    params: Promise.resolve({ id: '33333333-3333-4333-8333-333333333333' }),
    searchParams: Promise.resolve({}),
  }));
  expect(screen.getByRole('heading', { name: 'Недостаточно прав' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'К списку заявок' })).toHaveAttribute('href', href);
});
