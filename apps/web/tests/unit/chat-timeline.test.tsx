import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ChatTimeline } from '../../src/features/chat/ui/chat-timeline';

it('shows an empty state in place of the conversation when there are no messages', () => {
  render(<ChatTimeline messages={[]} />);

  expect(screen.getByText('Сообщений пока нет')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

it('identifies each author by role and keeps the order of role and time on each side', async () => {
  const { demoMessages } = await import('../../src/app/demo-ticket');
  render(<ChatTimeline messages={demoMessages} />);
  const [customer, operator] = screen.getAllByRole('article');
  expect(customer.textContent).toMatch(/^Клиент\d\d:\d\d/);
  expect(operator.textContent).toMatch(/^\d\d:\d\dОператор/);
});
