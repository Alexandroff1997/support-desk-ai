import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MessageComposer } from '../../src/features/chat/ui/message-composer';

it('shows a collapsed, accessible AI draft and expands its suggestion', async () => {
  const user = userEvent.setup();
  render(<MessageComposer onSend={vi.fn()} draft={{ text: 'Ожидаем доставку 10 декабря.', source: 'данные заказа' }} />);

  const toggle = screen.getByRole('button', { name: /ИИ-черновик/ });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('Ожидаем доставку 10 декабря.')).toBeInTheDocument();

  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Ожидаем доставку 10 декабря.')).toBeVisible();
});

it('inserts the suggestion at the selection without losing the rest of the reply', async () => {
  const user = userEvent.setup();
  render(<MessageComposer onSend={vi.fn()} draft={{ text: '10 декабря.' }} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' }) as HTMLTextAreaElement;
  await user.type(field, 'Доставка будет . Ждём вас!');
  field.setSelectionRange(15, 16);
  await user.click(screen.getByRole('button', { name: 'ИИ-черновик' }));
  await user.click(screen.getByRole('button', { name: /Вставить в ответ/ }));

  expect(field).toHaveValue('Доставка будет 10 декабря. Ждём вас!');
  await waitFor(() => expect(field).toHaveFocus());
  expect(screen.getByRole('status')).toHaveTextContent('Отправьте его отдельным действием');
});

it('does not submit Enter during IME composition', () => {
  const send = vi.fn();
  render(<MessageComposer onSend={send} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  fireEvent.change(field, { target: { value: 'текст' } });
  fireEvent.keyDown(field, { key: 'Enter', isComposing: true });

  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(field).toHaveValue('текст');
  expect(send).not.toHaveBeenCalled();
});

it('consumes a draft once even if submit is triggered twice before React renders', () => {
  const send = vi.fn(async () => {});
  render(<MessageComposer onSend={send} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  const button = screen.getByRole('button', { name: 'Отправить сообщение' });
  fireEvent.change(field, { target: { value: 'Первое сообщение' } });

  act(() => {
    button.click();
    button.click();
  });

  expect(send).toHaveBeenCalledExactlyOnceWith('Первое сообщение');
  expect(field).toHaveValue('');
});

it('keeps the next draft even when the preceding send is rejected after editing', async () => {
  const attempt = Promise.withResolvers<'blocked'>();
  render(<MessageComposer onSend={() => attempt.promise} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  fireEvent.change(field, { target: { value: 'Первое сообщение' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить сообщение' }));
  expect(field).toHaveValue('');
  fireEvent.change(field, { target: { value: 'Следующее сообщение' } });
  await act(async () => { attempt.resolve('blocked'); });

  expect(field).toHaveValue('Следующее сообщение');
});

it('exposes a failed delivery and the way back to it beside the message field', async () => {
  const user = userEvent.setup();
  const showFailed = vi.fn();
  render(<MessageComposer onSend={vi.fn()} deliveryNotice="Есть неотправленное сообщение." onShowFailed={showFailed} />);
  expect(screen.getByRole('status')).toHaveTextContent('Есть неотправленное сообщение.');
  await user.click(screen.getByRole('button', { name: 'К неотправленному сообщению' }));
  expect(showFailed).toHaveBeenCalledOnce();
});

it('keeps manual input when the operator retries an unavailable AI draft', async () => {
  const user = userEvent.setup();
  const refresh = vi.fn();
  render(<MessageComposer onSend={vi.fn()} draftNotice="Не удалось загрузить ИИ-черновик." onRefreshDraft={refresh} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Мой ответ');
  await user.click(screen.getByRole('button', { name: 'Проверить черновик снова' }));
  expect(refresh).toHaveBeenCalledOnce();
  expect(field).toHaveValue('Мой ответ');
});

it('disables input, focus and sending while a ticket is closed', async () => {
  const user = userEvent.setup();
  const send = vi.fn(async () => {});
  render(<MessageComposer onSend={send} readOnlyReason="Заявка закрыта." />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  expect(field).toBeDisabled();
  expect(field).toHaveAttribute('placeholder', 'Заявка закрыта.');
  expect(field).toHaveAccessibleDescription('Заявка закрыта.');
  await user.click(field);
  expect(field).not.toHaveFocus();
  await user.type(field, 'Недоступный ответ');
  expect(field).toHaveValue('');
  const sendButton = screen.getByRole('button', { name: 'Отправить сообщение' });
  expect(sendButton).toBeDisabled();
  await user.click(sendButton);
  expect(send).not.toHaveBeenCalled();
});

it('preserves the reply on closure and restores normal editing when sending becomes available', async () => {
  const user = userEvent.setup();
  const send = vi.fn(async () => {});
  const draft = { text: 'ИИ-ответ' };
  const { rerender } = render(<MessageComposer onSend={send} draft={draft} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Мой ответ');

  rerender(<MessageComposer onSend={send} draft={draft} readOnlyReason="Заявка закрыта." />);
  expect(field).toBeDisabled();
  expect(field).toHaveValue('Мой ответ');
  expect(screen.queryByRole('button', { name: 'Вставить в ответ' })).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Заявка закрыта.');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(send).not.toHaveBeenCalled();

  rerender(<MessageComposer onSend={send} />);
  expect(field).toBeEnabled();
  expect(field).toHaveAttribute('placeholder', 'Введите сообщение…');
  await user.type(field, ' дополнен{Enter}');
  expect(send).toHaveBeenCalledExactlyOnceWith('Мой ответ дополнен');
  expect(field).toHaveValue('');
});
