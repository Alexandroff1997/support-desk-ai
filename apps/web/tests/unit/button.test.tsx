import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Button } from '../../src/shared/ui/button';

it('runs its action without submitting the surrounding form by default', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const onSubmit = vi.fn((event) => event.preventDefault());

  render(
    <form onSubmit={onSubmit}>
      <Button onClick={onClick}>Детали заявки</Button>
    </form>,
  );

  await user.click(screen.getByRole('button', { name: 'Детали заявки' }));

  expect(onClick).toHaveBeenCalledOnce();
  expect(onSubmit).not.toHaveBeenCalled();
});
