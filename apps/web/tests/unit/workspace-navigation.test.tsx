import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WorkspaceNavigation } from '../../src/widgets/workspace-navigation/workspace-navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/tickets/11111111-1111-4111-8111-111111111111' }));

it('shows one unambiguous list destination and does not mark it current on a ticket', () => {
  render(<WorkspaceNavigation
    ticketList={<div />}
    listLink={{ href: '/tickets', label: 'Мои заявки' }}
    theme="light"
    ticketDetails={<button>Заявка</button>}
  />);

  const rail = within(screen.getByRole('navigation', { name: 'Основная навигация' }));
  expect(rail.getAllByRole('link')).toHaveLength(1);
  expect(rail.getByRole('link', { name: 'Мои заявки' })).not.toHaveAttribute('aria-current');
});
