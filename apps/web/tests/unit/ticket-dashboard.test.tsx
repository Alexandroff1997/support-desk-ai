import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TicketDashboard } from '../../src/widgets/ticket-list/ticket-dashboard';
import { ApiError } from '../../src/shared/api/api-error';

const { claimTicketMock, getTicketMock, listTicketsMock, pushMock, socketMock } = vi.hoisted(() => ({
  claimTicketMock: vi.fn(),
  getTicketMock: vi.fn(),
  listTicketsMock: vi.fn(),
  pushMock: vi.fn(),
  socketMock: { on: vi.fn(), off: vi.fn(), connect: vi.fn(), disconnect: vi.fn() },
}));

vi.mock('../../src/entities/ticket/api/tickets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/entities/ticket/api/tickets')>();
  return { ...actual, claimTicket: claimTicketMock, getTicket: getTicketMock, listTickets: listTicketsMock };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));
vi.mock('../../src/entities/session/model/socket-provider', () => ({ useSessionSocket: () => socketMock }));

const ticket = {
  id: 'ecb0642f-3d88-4a18-a045-f9029aab5e4a',
  customerId: '4f8a3499-89ce-4777-a346-2dc1be07761f',
  assigneeId: null,
  categoryId: null,
  orderNumber: null,
  subject: 'Не пришёл заказ',
  status: 'open' as const,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

function renderDashboard(scope: 'mine' | 'queue' = 'queue') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TicketDashboard scope={scope} operatorId="current-operator" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  claimTicketMock.mockReset();
  getTicketMock.mockReset();
  listTicketsMock.mockReset();
  pushMock.mockReset();
  socketMock.on.mockReset();
  socketMock.off.mockReset();
  socketMock.connect.mockReset();
  socketMock.disconnect.mockReset();
  listTicketsMock.mockResolvedValue({ items: [ticket], nextCursor: null });
});

it('offers a visible manual refresh for the operator queue', async () => {
  renderDashboard();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Взять в работу' })).toHaveLength(2));
  const before = listTicketsMock.mock.calls.length;

  fireEvent.click(screen.getByRole('button', { name: 'Обновить очередь' }));

  await waitFor(() => expect(listTicketsMock.mock.calls.length).toBeGreaterThan(before));
});

it('only offers relevant controls for the open queue and searches by order or subject', async () => {
  listTicketsMock.mockResolvedValue({ items: [ticket, { ...ticket, id: 'second-ticket', orderNumber: 1042, subject: 'Помощь с возвратом' }], nextCursor: null });
  renderDashboard();
  const search = await screen.findByRole('searchbox');
  expect(screen.queryByRole('group', { name: 'Фильтр по статусу' })).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: '1042' } });
  expect(screen.getAllByRole('link', { name: /Помощь с возвратом/ })).toHaveLength(2);
  expect(screen.queryByText(ticket.subject)).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'ПРИШЁЛ' } });
  expect(screen.getAllByText(ticket.subject)).toHaveLength(2);
  expect(screen.queryByText('Помощь с возвратом')).not.toBeInTheDocument();
  expect(listTicketsMock).toHaveBeenCalledWith('queue', null, expect.anything(), undefined);
});

it('requests filtered pages from the server and preserves focus on the active filter', async () => {
  listTicketsMock.mockResolvedValueOnce({ items: [ticket], nextCursor: 'next-page' })
    .mockResolvedValueOnce({ items: [{ ...ticket, status: 'in_progress', subject: 'Обмен' }], nextCursor: null });
  renderDashboard('mine');
  const filter = await screen.findByRole('button', { name: 'В работе' });
  filter.focus();
  fireEvent.click(filter);
  expect(await screen.findAllByText('Обмен')).toHaveLength(2);
  expect(screen.queryByText(ticket.subject)).not.toBeInTheDocument();
  expect(filter).toHaveFocus();
  expect(filter).toHaveAttribute('aria-pressed', 'true');
  expect(listTicketsMock).toHaveBeenCalledWith('mine', null, expect.anything(), 'in_progress');
});

it('reconciles queue and assigned tickets after an ambiguous claim response', async () => {
  let queueReads = 0;
  listTicketsMock.mockImplementation(async (scope: string) => ({
    items: scope === 'queue' && queueReads++ === 0 ? [ticket] : [],
    nextCursor: null,
  }));
  claimTicketMock.mockRejectedValue(new ApiError('INVALID_RESPONSE', 200, 'Invalid response'));
  getTicketMock.mockResolvedValue({ ...ticket, assigneeId: 'current-operator', status: 'in_progress' });
  renderDashboard();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Взять в работу' })).toHaveLength(2));

  fireEvent.click(screen.getAllByRole('button', { name: 'Взять в работу' })[0]);

  await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/tickets/${ticket.id}`));
  expect(listTicketsMock).toHaveBeenCalledWith('queue', null, expect.anything(), undefined);
  expect(getTicketMock).toHaveBeenCalledWith(ticket.id, expect.anything());
  await waitFor(() => expect(screen.getByText('Очередь пуста')).toBeVisible());
});

it('keeps the established conflict message when a claim loses a race', async () => {
  claimTicketMock.mockRejectedValue(new ApiError('CONFLICT', 409, 'Conflict'));
  renderDashboard();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Взять в работу' })).toHaveLength(2));

  fireEvent.click(screen.getAllByRole('button', { name: 'Взять в работу' })[0]);

  expect(await screen.findByRole('alert')).toHaveTextContent('Заявку уже взял другой оператор.');
});
