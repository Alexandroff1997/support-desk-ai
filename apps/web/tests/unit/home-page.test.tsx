import { expect, it, vi } from 'vitest';
import HomePage from '../../src/app/page';

const { getServerSession, redirect } = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  redirect: vi.fn((href: string) => { throw new Error(`Redirect to ${href}`); }),
}));

vi.mock('../../src/entities/session/api/get-me.server', () => ({ getServerSession }));
vi.mock('next/navigation', () => ({ redirect }));
it.each([['customer', '/tickets'], ['agent', '/desk']])('redirects a signed-in %s to their home', async (role, href) => {
  getServerSession.mockResolvedValue({ role });
  await expect(async () => HomePage()).rejects.toThrow(`Redirect to ${href}`);
  expect(redirect).toHaveBeenLastCalledWith(href);
});

it('redirects a guest to login', async () => {
  getServerSession.mockResolvedValue(null);
  await expect(async () => HomePage()).rejects.toThrow('Redirect to /login');
  expect(redirect).toHaveBeenLastCalledWith('/login');
});
