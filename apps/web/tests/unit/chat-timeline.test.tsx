import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ChatTimeline } from '../../src/features/chat/ui/chat-timeline';

it('shows an empty state in place of the conversation when there are no messages', () => {
  render(<ChatTimeline messages={[]} />);

  expect(screen.getByText('Сообщений пока нет')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});
