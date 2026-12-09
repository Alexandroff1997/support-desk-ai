import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MessageComposer } from '../../src/features/chat/ui/message-composer';

it('shows a collapsed, accessible AI draft and expands its suggestion', async () => {
  const user = userEvent.setup();
  render(<MessageComposer draft={{ text: 'Ожидаем доставку 10 декабря.', source: 'данные заказа' }} />);

  const toggle = screen.getByRole('button', { name: /ИИ-черновик/ });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('Ожидаем доставку 10 декабря.')).toBeInTheDocument();

  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Ожидаем доставку 10 декабря.')).toBeVisible();
});

it('inserts the suggestion at the selection without losing the rest of the reply', async () => {
  const user = userEvent.setup();
  render(<MessageComposer draft={{ text: '10 декабря.' }} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' }) as HTMLTextAreaElement;
  await user.type(field, 'Доставка будет . Ждём вас!');
  field.setSelectionRange(15, 16);
  await user.click(screen.getByRole('button', { name: 'ИИ-черновик' }));
  await user.click(screen.getByRole('button', { name: /Вставить в ответ/ }));

  expect(field).toHaveValue('Доставка будет 10 декабря. Ждём вас!');
  await waitFor(() => expect(field).toHaveFocus());
  expect(screen.getByRole('status')).toHaveTextContent('Отправьте его отдельным действием');
});

it('does not claim a successful send and preserves the reply after Enter', async () => {
  const user = userEvent.setup();
  render(<MessageComposer />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Ответ клиенту');
  await user.keyboard('{Enter}');

  expect(field).toHaveValue('Ответ клиенту');
  expect(screen.getByRole('status')).toHaveTextContent('Отправка недоступна');
});

it('shows the no-draft state when the operator draft is null', () => {
  render(<MessageComposer draft={null} />);
  expect(screen.getByText('Черновика пока нет')).toBeInTheDocument();
});

it('keeps selected files removable but does not enable file-only sending', async () => {
  const user = userEvent.setup();
  render(<MessageComposer />);
  const send = screen.getByRole('button', { name: 'Отправить сообщение' });
  const file = new File(['content'], 'invoice.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Выбрать вложения'), { target: { files: [file] } });

  expect(send).toBeDisabled();
  expect(screen.getByText('invoice.pdf')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Удалить вложение invoice.pdf' }));
  expect(screen.queryByText('invoice.pdf')).not.toBeInTheDocument();
});

it('does not submit Enter during IME composition', () => {
  render(<MessageComposer />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  fireEvent.change(field, { target: { value: 'текст' } });
  fireEvent.keyDown(field, { key: 'Enter', isComposing: true });

  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(field).toHaveValue('текст');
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
  render(<MessageComposer deliveryNotice="Есть неотправленное сообщение." onShowFailed={showFailed} />);
  expect(screen.getByRole('status')).toHaveTextContent('Есть неотправленное сообщение.');
  await user.click(screen.getByRole('button', { name: 'К неотправленному сообщению' }));
  expect(showFailed).toHaveBeenCalledOnce();
});

it('keeps manual input when the operator retries an unavailable AI draft', async () => {
  const user = userEvent.setup();
  const refresh = vi.fn();
  render(<MessageComposer draftNotice="Не удалось загрузить ИИ-черновик." onRefreshDraft={refresh} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Мой ответ');
  await user.click(screen.getByRole('button', { name: 'Проверить черновик снова' }));
  expect(refresh).toHaveBeenCalledOnce();
  expect(field).toHaveValue('Мой ответ');
});
