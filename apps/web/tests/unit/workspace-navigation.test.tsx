import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SnowProvider } from '../../src/features/snow/ui/snow-provider';
import { WorkspaceNavigation } from '../../src/widgets/workspace-navigation/workspace-navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/tickets/11111111-1111-4111-8111-111111111111' }));

it('shows one unambiguous list destination and does not mark it current on a ticket', () => {
  render(<WorkspaceNavigation
    ticketList={<div />}
    listLink={{ href: '/tickets', label: 'Мои заявки' }}
    theme="light"
    ticketDetails={<button>Заявка</button>}
    sessionAction={<button>Выйти</button>}
  />, { wrapper: SnowProvider });

  const rail = within(screen.getByRole('navigation', { name: 'Основная навигация' }));
  expect(rail.getAllByRole('link')).toHaveLength(1);
  expect(rail.getByRole('link', { name: 'Мои заявки' })).not.toHaveAttribute('aria-current');
});

it('links both brands to the home route and keeps the assigned list as its own destination', () => {
  render(<WorkspaceNavigation
    ticketList={<div />}
    listLink={{ href: '/desk?scope=mine', label: 'Назначенные мне' }}
    theme="light"
    ticketDetails={<button>Заявка</button>}
    sessionAction={<button>Выйти</button>}
  />, { wrapper: SnowProvider });

  const brands = screen.getAllByRole('link', { name: 'Support Desk' });
  expect(brands).toHaveLength(2);
  for (const brand of brands) expect(brand).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: 'Назначенные мне' })).toHaveAttribute('href', '/desk?scope=mine');
});
