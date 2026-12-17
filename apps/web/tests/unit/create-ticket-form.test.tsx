import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { CreateTicketForm } from '../../src/features/create-ticket/ui/create-ticket-form';
import { ApiError } from '../../src/shared/api/api-error';

const { createTicketMock, listOrdersMock, pushMock } = vi.hoisted(() => ({
  createTicketMock: vi.fn(),
  listOrdersMock: vi.fn(),
  pushMock: vi.fn(),
}));

const orders = { items: [
  { number: 1042, createdAt: '2026-12-09T12:00:00.000Z' },
  { number: 1048, createdAt: '2026-12-10T12:00:00.000Z' },
] };

vi.mock('../../src/entities/ticket/api/tickets', () => ({
  createTicket: createTicketMock,
  listCategories: vi.fn().mockResolvedValue({
    items: [
      { id: 'a1000000-0000-4000-8000-000000000001', name: 'Orders' },
      { id: 'a1000000-0000-4000-8000-000000000002', name: 'Account' },
      { id: 'a1000000-0000-4000-8000-000000000003', name: 'Other' },
      { id: 'a1000000-0000-4000-8000-000000000004', name: 'Доставка' },
    ],
  }),
  listOrders: listOrdersMock,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));

beforeEach(() => {
  createTicketMock.mockReset();
  listOrdersMock.mockReset().mockResolvedValue(orders);
  pushMock.mockReset();
});

function renderForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><CreateTicketForm userId="customer-1" /></QueryClientProvider>);
}

const orderField = () => screen.getByRole('combobox', { name: 'Заказ (необязательно)' });

async function fillForm() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Тема'), 'Lost package');
  await user.type(screen.getByLabelText('Описание'), 'The package did not arrive.');
  return user;
}

it('shows Russian category labels and submits the selected category ID', async () => {
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  renderForm();
  const categoryField = screen.getByRole('combobox', { name: /Категория/ });
  const ordersCategory = await within(categoryField).findByRole('option', { name: 'Заказы' });

  expect(within(categoryField).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Без категории', 'Заказы', 'Аккаунт', 'Другое', 'Доставка',
  ]);
  const user = await fillForm();
  await user.selectOptions(categoryField, ordersCategory);
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  expect(createTicketMock).toHaveBeenCalledWith(expect.objectContaining({
    categoryId: 'a1000000-0000-4000-8000-000000000001',
  }));
});

it('shows the order number and localized date and submits the number', async () => {
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  renderForm();
  const option = await within(orderField()).findByRole('option', { name: /№1042/ });
  const date = new Intl.DateTimeFormat('ru-RU').format(new Date(orders.items[0].createdAt));
  expect(option).toHaveTextContent(`№1042 · ${date}`);
  expect(orderField()).toHaveValue('');

  const user = await fillForm();
  await user.selectOptions(orderField(), option);
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  expect(createTicketMock).toHaveBeenCalledWith(expect.objectContaining({ orderNumber: 1042 }));
});

it('submits without an order when the list is empty', async () => {
  listOrdersMock.mockResolvedValue({ items: [] });
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  renderForm();
  await waitFor(() => expect(orderField()).toBeEnabled());
  expect(within(orderField()).getAllByRole('option').map((option) => option.textContent)).toEqual(['Без привязки']);

  const user = await fillForm();
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  expect(JSON.parse(JSON.stringify(createTicketMock.mock.calls[0][0]))).not.toHaveProperty('orderNumber');
});

it('keeps ticket creation available when orders fail to load', async () => {
  listOrdersMock.mockRejectedValue(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'));
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  renderForm();
  await screen.findByText('Не удалось загрузить заказы.');

  const user = await fillForm();
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  expect(JSON.parse(JSON.stringify(createTicketMock.mock.calls[0][0]))).not.toHaveProperty('orderNumber');
});

it('retries loading orders when requested', async () => {
  listOrdersMock.mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'));
  renderForm();
  const error = await screen.findByRole('alert');
  expect(orderField()).toBeDisabled();

  await userEvent.click(within(error).getByRole('button', { name: 'Повторить' }));
  await within(orderField()).findByRole('option', { name: /№1042/ });
  expect(orderField()).toBeEnabled();
});

it.each([
  new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'),
  new ApiError('INVALID_RESPONSE', 201, 'Invalid response'),
])('reuses the same request UUID when retrying an ambiguous creation failure (%s)', async (error) => {
  createTicketMock
    .mockRejectedValueOnce(error)
    .mockResolvedValue({ id: 'ticket-1' });
  renderForm();

  const user = await fillForm();
  const option = await within(orderField()).findByRole('option', { name: /№1042/ });
  await user.selectOptions(orderField(), option);
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Не удалось проверить, создана ли заявка. Повторите отправку с теми же данными.',
  );
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/tickets/ticket-1'));
  expect(createTicketMock).toHaveBeenCalledTimes(2);
  const firstRequest = createTicketMock.mock.calls[0][0];
  const retryRequest = createTicketMock.mock.calls[1][0];
  expect(firstRequest.clientRequestId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(firstRequest.orderNumber).toBe(1042);
  expect(retryRequest).toEqual(firstRequest);
});

it('retains the request UUID until the successful navigation unmounts the form', async () => {
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  renderForm();
  const user = await fillForm();
  const submit = screen.getByRole('button', { name: 'Создать заявку' });
  await user.click(submit);
  await waitFor(() => expect(pushMock).toHaveBeenCalledOnce());
  await user.click(submit);
  expect(createTicketMock.mock.calls[1][0]).toEqual(createTicketMock.mock.calls[0][0]);
});

it('uses a new request UUID when the user changes the order selection', async () => {
  createTicketMock
    .mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'))
    .mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'));
  renderForm();

  const user = await fillForm();
  const option = await within(orderField()).findByRole('option', { name: /№1042/ });
  await user.selectOptions(orderField(), option);
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  await screen.findByRole('alert');
  await user.selectOptions(orderField(), '');
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  await waitFor(() => expect(createTicketMock).toHaveBeenCalledTimes(2));
  expect(JSON.parse(JSON.stringify(createTicketMock.mock.calls[1][0]))).not.toHaveProperty('orderNumber');
  expect(createTicketMock.mock.calls[1][0].clientRequestId).not.toBe(
    createTicketMock.mock.calls[0][0].clientRequestId,
  );
});
