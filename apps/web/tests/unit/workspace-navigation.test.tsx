import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WorkspaceNavigation } from '../../src/widgets/ticket-workspace/workspace-navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/tickets/11111111-1111-4111-8111-111111111111' }));

it('provides a mobile list menu and does not mark its destination current on a ticket', () => {
  render(<WorkspaceNavigation
    ticketList={<div />}
    listLink={{ href: '/tickets', label: 'Мои заявки' }}
  />);

  expect(screen.getByRole('button', { name: 'Открыть меню' })).toBeVisible();
  expect(within(screen.getByRole('complementary', { name: 'Навигация по диалогам' })).getByRole('link', { name: 'Мои заявки' })).not.toHaveAttribute('aria-current');
});

it('keeps the assigned list as its own destination without duplicating account controls', () => {
  render(<WorkspaceNavigation
    ticketList={<div />}
    listLink={{ href: '/desk?scope=mine', label: 'Назначенные мне' }}
    isOperator
  />);

  expect(within(screen.getByRole('complementary', { name: 'Навигация по диалогам' })).getByRole('link', { name: 'Назначенные мне' })).toHaveAttribute('href', '/desk?scope=mine');
  expect(screen.queryByRole('button', { name: 'Настройки' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument();
});
