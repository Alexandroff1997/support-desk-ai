import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { CreateTicketForm } from '../../src/features/create-ticket/ui/create-ticket-form';
import { ApiError } from '../../src/shared/api/api-error';

const { createTicketMock, invalidateQueriesMock, pushMock } = vi.hoisted(() => ({
  createTicketMock: vi.fn(),
  invalidateQueriesMock: vi.fn(),
  pushMock: vi.fn(),
}));

vi.mock('../../src/entities/ticket/api/tickets', () => ({
  createTicket: createTicketMock,
  listCategories: vi.fn(),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: {
      items: [
        { id: 'a1000000-0000-4000-8000-000000000001', name: 'Orders' },
        { id: 'a1000000-0000-4000-8000-000000000002', name: 'Account' },
        { id: 'a1000000-0000-4000-8000-000000000003', name: 'Other' },
        { id: 'a1000000-0000-4000-8000-000000000004', name: 'Доставка' },
      ],
    },
    isPending: false,
    isError: false,
  }),
  useQueryClient: () => ({ invalidateQueries: invalidateQueriesMock }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));

beforeEach(() => {
  createTicketMock.mockReset();
  invalidateQueriesMock.mockReset();
  pushMock.mockReset();
});

async function fillForm(subject = 'Lost package') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Тема'), subject);
  await user.type(screen.getByLabelText('Описание'), 'The package did not arrive.');
  return user;
}

it('shows Russian category labels and submits the selected category ID', async () => {
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  render(<CreateTicketForm />);

  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Без категории', 'Заказы', 'Аккаунт', 'Другое', 'Доставка',
  ]);
  const user = await fillForm();
  await user.selectOptions(screen.getByRole('combobox'), screen.getByRole('option', { name: 'Заказы' }));
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  expect(createTicketMock).toHaveBeenCalledWith(expect.objectContaining({
    categoryId: 'a1000000-0000-4000-8000-000000000001',
  }));
});

it.each([
  new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'),
  new ApiError('INVALID_RESPONSE', 201, 'Invalid response'),
])('reuses the same request UUID when retrying an ambiguous creation failure (%s)', async (error) => {
  const user = userEvent.setup();
  createTicketMock
    .mockRejectedValueOnce(error)
    .mockResolvedValue({ id: 'ticket-1' });
  render(<CreateTicketForm />);

  await fillForm();
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/tickets/ticket-1'));
  expect(createTicketMock).toHaveBeenCalledTimes(2);
  const firstRequest = createTicketMock.mock.calls[0][0];
  const retryRequest = createTicketMock.mock.calls[1][0];
  expect(firstRequest.clientRequestId).toMatch(/^[0-9a-f-]{36}$/i);
  expect(retryRequest).toEqual(firstRequest);
});

it('retains the request UUID until the successful navigation unmounts the form', async () => {
  createTicketMock.mockResolvedValue({ id: 'ticket-1' });
  render(<CreateTicketForm />);
  const user = await fillForm();
  const submit = screen.getByRole('button', { name: 'Создать заявку' });
  await user.click(submit);
  await waitFor(() => expect(pushMock).toHaveBeenCalledOnce());
  await user.click(submit);
  expect(createTicketMock.mock.calls[1][0]).toEqual(createTicketMock.mock.calls[0][0]);
});

it('uses a new request UUID when the user changes the form into a new intent', async () => {
  const user = userEvent.setup();
  createTicketMock
    .mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'))
    .mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'));
  render(<CreateTicketForm />);

  await fillForm();
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));
  await screen.findByRole('alert');
  fireEvent.change(screen.getByLabelText('Тема'), { target: { value: 'Wrong address' } });
  await user.click(screen.getByRole('button', { name: 'Создать заявку' }));

  await waitFor(() => expect(createTicketMock).toHaveBeenCalledTimes(2));
  expect(createTicketMock.mock.calls[1][0].clientRequestId).not.toBe(
    createTicketMock.mock.calls[0][0].clientRequestId,
  );
});
