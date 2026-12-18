import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { HelpHome } from '../../src/widgets/help-home/help-home';

it('filters answers from the published support knowledge base', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HelpHome /></QueryClientProvider>);
  expect(screen.getByText('Сколько занимает доставка?')).toBeVisible();
  fireEvent.click(screen.getByText('Сколько занимает доставка?'));
  expect(screen.getByText(/от 2 до 5 рабочих дней после отправки/)).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по вопросам' }), { target: { value: 'гарантия' } });
  fireEvent.click(screen.getByText('Что нужно для гарантии?'));
  expect(screen.getByText(/номер заказа и описание неисправности/)).toBeVisible();
  expect(screen.queryByText(/от 2 до 5 рабочих дней после отправки/)).not.toBeInTheDocument();
});
