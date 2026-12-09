import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ErrorPage from '../../src/app/error';
import Loading from '../../src/app/demo/loading';

it('announces a pending ticket and offers retry on a route error', () => {
  const reset = vi.fn();
  const { rerender } = render(<Loading />);
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем заявку');
  rerender(<ErrorPage reset={reset} />);
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(reset).toHaveBeenCalledOnce();
});
