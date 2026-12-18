import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Message } from '@support-desk/contracts';
import { demoMessages } from '../fixtures/ticket-data';
import { ChatTimeline } from '../../src/features/chat/ui/chat-timeline';
import type { OutgoingMessage } from '../../src/features/chat/model/message-history';

const customerId = demoMessages[0].authorId;
const agentId = demoMessages[1].authorId;

function customerMessage(index: number, overrides: Partial<Message> = {}): Message {
  return { ...demoMessages[0], id: `message-${index}`, clientMessageId: `client-${index}`, seq: index, text: `Reply ${index}`, ...overrides };
}

it('shows an empty state in place of the conversation when there are no messages', () => {
  render(<ChatTimeline messages={[]} currentUserId={agentId} />);
  expect(screen.getByText('Сообщений пока нет')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

it('groups consecutive messages from the same author and splits them when the author changes', () => {
  render(<ChatTimeline currentUserId={agentId} messages={[
    customerMessage(1), customerMessage(2), customerMessage(3), demoMessages[1], customerMessage(5),
  ]} />);
  const articles = screen.getAllByRole('article');
  expect(articles.map((article) => article.dataset.groupPosition)).toEqual(['first', 'middle', 'last', 'single', 'single']);
  expect(articles.map((article) => within(article).getByText(/Reply|Заказ/).textContent)).toEqual([
    'Reply 1', 'Reply 2', 'Reply 3', 'Заказ уже в пути.', 'Reply 5',
  ]);
  expect(articles[0]).toHaveAccessibleName('Клиент, 14:12');
  expect(articles[3]).toHaveAccessibleName('Оператор, 14:15');
});

it('starts a new group and a date separator at midnight, even for the same author', () => {
  render(<ChatTimeline currentUserId={customerId} messages={[
    customerMessage(1, { createdAt: '2026-12-08T23:59:00.000Z' }),
    customerMessage(2, { createdAt: '2026-12-09T00:01:00.000Z' }),
    customerMessage(3, { createdAt: '2026-12-09T08:00:00.000Z' }),
  ]} />);
  expect(screen.getAllByRole('article').map((article) => article.dataset.groupPosition)).toEqual(['single', 'first', 'last']);
  expect(screen.getByText('8 декабря')).toBeInTheDocument();
  expect(screen.getByText('9 декабря')).toBeInTheDocument();
});

it('does not merge different people who have the same role', () => {
  render(<ChatTimeline currentUserId={agentId} messages={[
    customerMessage(1), customerMessage(2, { authorId: 'another-customer' }),
  ]} />);
  expect(screen.getAllByRole('article').map((article) => article.dataset.groupPosition)).toEqual(['single', 'single']);
});

it('aligns the viewer messages to the outgoing side for customers and operators', () => {
  const { rerender } = render(<ChatTimeline currentUserId={customerId} messages={demoMessages} />);
  expect(screen.getAllByRole('article').map((article) => article.dataset.direction)).toEqual(['outgoing', 'incoming', 'outgoing']);
  rerender(<ChatTimeline currentUserId={agentId} messages={demoMessages} />);
  expect(screen.getAllByRole('article').map((article) => article.dataset.direction)).toEqual(['incoming', 'outgoing', 'incoming']);
});

it('keeps pending and failed messages in the group and retries the exact failed message', () => {
  const retry = vi.fn();
  const pending: OutgoingMessage = { ...customerMessage(2), delivery: 'pending' };
  const failed: OutgoingMessage = { ...customerMessage(3), delivery: 'failed' };
  render(<ChatTimeline currentUserId={customerId} messages={[customerMessage(1), pending, failed]} onRetry={retry} />);
  const articles = screen.getAllByRole('article');
  expect(articles.map((article) => article.dataset.groupPosition)).toEqual(['first', 'middle', 'last']);
  expect(within(articles[0]).getByRole('img', { name: 'Отправлено' })).toBeInTheDocument();
  expect(within(articles[1]).getByText('Отправляется…')).toBeInTheDocument();
  expect(within(articles[2]).getByText('Не удалось отправить')).toBeInTheDocument();
  within(articles[2]).getByRole('button', { name: 'Повторить' }).click();
  expect(retry).toHaveBeenCalledExactlyOnceWith(failed);
});
