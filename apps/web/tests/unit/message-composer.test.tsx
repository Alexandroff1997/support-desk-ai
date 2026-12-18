import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MessageComposer } from '../../src/features/chat/ui/message-composer';

it('shows a draft source with its excerpt and the manual review flag', async () => {
  const user = userEvent.setup();
  render(<MessageComposer onSend={vi.fn()} draft={{
    text: 'Ожидаем доставку 10 декабря.',
    category: 'Orders',
    needsHuman: true,
    citations: [{ sourceId: 'delivery', title: 'Данные заказа', excerpt: 'Доставка запланирована на 10 декабря.' }],
  }} />);

  expect(screen.getByText('Категория заявки: Заказы')).toBeVisible();
  expect(screen.getByText('Нужна проверка оператора')).toBeVisible();
  await user.click(screen.getByText('Источники'));
  expect(screen.getByText('Данные заказа')).toBeVisible();
  expect(screen.getByText('Доставка запланирована на 10 декабря.')).toBeVisible();
  expect(screen.getByText('Ожидаем доставку 10 декабря.')).toBeVisible();
});

it('asks before replacing a reply and restores focus without sending', async () => {
  const user = userEvent.setup();
  const send = vi.fn();
  render(<MessageComposer onSend={send} draft={{ text: 'Доставка будет 10 декабря.' }} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Мой ручной ответ');
  await user.click(screen.getByRole('button', { name: 'Вставить в ответ' }));
  await user.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(field).toHaveValue('Мой ручной ответ');

  await user.click(screen.getByRole('button', { name: 'Вставить в ответ' }));
  await user.click(screen.getByRole('button', { name: 'Заменить ответ' }));
  expect(field).toHaveValue('Доставка будет 10 декабря.');
  await waitFor(() => expect(field).toHaveFocus());
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent('Отправьте его отдельным действием');
});

it('blocks insertion as soon as a newer customer message makes the draft stale', async () => {
  const user = userEvent.setup();
  const send = vi.fn();
  const { rerender } = render(<MessageComposer onSend={send} draft={{ text: 'Предыдущий черновик' }} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  await user.type(field, 'Мой ответ');
  await user.click(screen.getByRole('button', { name: 'Вставить в ответ' }));
  await expect(screen.getByRole('button', { name: 'Заменить ответ' })).toBeVisible();
  rerender(<MessageComposer onSend={send} draft={{ text: 'Предыдущий черновик', stale: true }} />);
  expect(screen.getByText('Черновик устарел')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Заменить ответ' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Вставить в ответ' })).toBeDisabled();
  expect(field).toHaveValue('Мой ответ');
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
  expect(field).toHaveAttribute('placeholder', 'Написать сообщение');
  await user.type(field, ' дополнен{Enter}');
  expect(send).toHaveBeenCalledExactlyOnceWith('Мой ответ дополнен');
  expect(field).toHaveValue('');
});

it('keeps an unfamiliar category name as provided by the API', () => {
  render(<MessageComposer onSend={vi.fn()} draft={{ text: 'Ответ', category: 'constructor' }} />);
  expect(screen.getByText('Категория заявки: constructor')).toBeVisible();
});

it('inserts a suggestion over the selection and returns the caret without sending', async () => {
  const user = userEvent.setup();
  const send = vi.fn();
  render(<MessageComposer onSend={send} draft={{ text: '10 декабря' }} />);
  const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Сообщение' });
  await user.type(field, 'Ждём завтра. Спасибо!');
  field.setSelectionRange(5, 11);
  await user.click(screen.getByRole('button', { name: 'Вставить в ответ' }));
  await user.click(screen.getByRole('button', { name: 'Вставить у курсора' }));
  expect(field).toHaveValue('Ждём 10 декабря. Спасибо!');
  await waitFor(() => expect(field).toHaveFocus());
  expect(field.selectionStart).toBe(15);
  expect(field.selectionEnd).toBe(15);
  expect(send).not.toHaveBeenCalled();
});

it.each([
  [4000, 'Спасибо!', ''],
  [3999, '👍', ''],
  [3998, 'Спасибо!', 'Сп'],
] as const)('respects the message limit when inserting into a %i character reply', async (length, text, suffix) => {
  const user = userEvent.setup();
  render(<MessageComposer onSend={vi.fn()} draft={{ text }} />);
  const field = screen.getByRole('textbox', { name: 'Сообщение' });
  const reply = 'Я'.repeat(length);
  fireEvent.change(field, { target: { value: reply } });
  await user.click(screen.getByRole('button', { name: 'Вставить в ответ' }));
  await user.click(screen.getByRole('button', { name: 'Вставить у курсора' }));
  expect(field).toHaveValue(reply + suffix);
  expect(screen.getByRole('status')).toHaveTextContent(/4000/);
});

it('restores unsent text only in the same conversation and clears it after sending', async () => {
  const send = vi.fn(async () => {});
  const editor = (draftKey: string) => <MessageComposer draftKey={draftKey} key={draftKey} onSend={send} />;
  const { rerender } = render(editor('customer:order'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Сохраните адрес' } });
  rerender(editor('other:order'));
  expect(screen.getByRole('textbox')).toHaveValue('');
  rerender(editor('customer:order'));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Сохраните адрес'));
  await userEvent.click(screen.getByRole('button', { name: 'Отправить сообщение' }));
  rerender(editor('customer:other'));
  rerender(editor('customer:order'));
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(send).toHaveBeenCalledExactlyOnceWith('Сохраните адрес');
});

it('lets a customer edit an order shortcut before sending', async () => {
  const send = vi.fn();
  render(<MessageComposer orderSubject="Где мой заказ?" onSend={send} />);
  await userEvent.click(screen.getByRole('button', { name: 'Уточнить время' }));
  expect(screen.getByRole('textbox')).toHaveValue('Можете уточнить время доставки?');
  expect(send).not.toHaveBeenCalled();
});

it('collapses the private draft without losing the manual reply', async () => {
  render(<MessageComposer draft={{ text: 'Предложение' }} onSend={vi.fn()} />);
  const field = screen.getByRole('textbox');
  fireEvent.change(field, { target: { value: 'Начало ответа' } });
  const toggle = screen.getByRole('button', { name: /Черновик ответа/ });
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Предложение')).not.toBeInTheDocument();
  expect(field).toHaveValue('Начало ответа');
});

it('offers return questions instead of delivery shortcuts on a return request', async () => {
  const send = vi.fn();
  render(<MessageComposer orderSubject="Возврат заказа №1042" onSend={send} />);
  expect(screen.queryByRole('button', { name: 'Перенести доставку' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Срок возврата' }));
  expect(screen.getByRole('textbox')).toHaveValue('В какой срок я могу вернуть товар?');
  expect(send).not.toHaveBeenCalled();
});
