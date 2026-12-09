import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { User } from '@support-desk/contracts';
import { LoginForm } from '../../src/features/sign-in/ui/login-form';
import { ApiError } from '../../src/shared/api/api-error';

const { signInMock } = vi.hoisted(() => ({ signInMock: vi.fn() }));

vi.mock('../../src/features/sign-in/api/sign-in', () => ({ signIn: signInMock }));

const signedInUser: User = {
  id: '4f8a3499-89ce-4777-a346-2dc1be07761f',
  email: 'client@example.com',
  role: 'customer',
  displayName: 'Клиент',
};

beforeEach(() => {
  signInMock.mockReset();
});

it('renders labeled credentials with password-manager autocomplete', () => {
  render(<LoginForm onSignedIn={vi.fn()} />);

  expect(screen.getByRole('textbox', { name: 'Электронная почта' })).toHaveAttribute('autocomplete', 'username');
  expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'current-password');
  expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
});

it('shows schema validation messages and does not call sign in for invalid credentials', async () => {
  const user = userEvent.setup();
  render(<LoginForm onSignedIn={vi.fn()} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), 'not-an-email');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  expect(await screen.findByText('Введите корректный адрес электронной почты.')).toBeInTheDocument();
  expect(screen.getByText('Введите пароль.')).toBeInTheDocument();
  expect(signInMock).not.toHaveBeenCalled();
});

it('submits valid credentials and reports the signed-in user', async () => {
  const user = userEvent.setup();
  const onSignedIn = vi.fn();
  signInMock.mockResolvedValue(signedInUser);
  render(<LoginForm onSignedIn={onSignedIn} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), signedInUser.email);
  await user.type(screen.getByLabelText('Пароль'), 'correct horse');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(signedInUser));
  expect(signInMock).toHaveBeenCalledWith({ email: signedInUser.email, password: 'correct horse' });
});

it('disables submission and announces pending while sign in is unresolved', async () => {
  const user = userEvent.setup();
  let resolveSignIn!: (user: User) => void;
  signInMock.mockReturnValue(new Promise((resolve) => { resolveSignIn = resolve; }));
  render(<LoginForm onSignedIn={vi.fn()} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), signedInUser.email);
  await user.type(screen.getByLabelText('Пароль'), 'password');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Выполняется вход…');
  resolveSignIn(signedInUser);
});

it('shows the same credential error for rejected credentials', async () => {
  const user = userEvent.setup();
  signInMock.mockRejectedValue(new ApiError('INVALID_CREDENTIALS', 401, 'Unauthorized'));
  render(<LoginForm onSignedIn={vi.fn()} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), signedInUser.email);
  await user.type(screen.getByLabelText('Пароль'), 'wrong password');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Неверная почта или пароль.');
});

it('shows a rate-limit message when the API returns HTTP 429', async () => {
  const user = userEvent.setup();
  signInMock.mockRejectedValue(new ApiError('RATE_LIMITED', 429, 'Too many requests'));
  render(<LoginForm onSignedIn={vi.fn()} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), signedInUser.email);
  await user.type(screen.getByLabelText('Пароль'), 'password');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много попыток. Попробуйте позже.');
});

it('shows a temporary-unavailability message for server errors', async () => {
  const user = userEvent.setup();
  signInMock.mockRejectedValue(new ApiError('SERVICE_UNAVAILABLE', 503, 'Unavailable'));
  render(<LoginForm onSignedIn={vi.fn()} />);

  await user.type(screen.getByRole('textbox', { name: 'Электронная почта' }), signedInUser.email);
  await user.type(screen.getByLabelText('Пароль'), 'password');
  await user.click(screen.getByRole('button', { name: 'Войти' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Сервис временно недоступен. Попробуйте позже.');
});
