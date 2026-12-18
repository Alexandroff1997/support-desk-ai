import type { User } from '@support-desk/contracts';
import { sessionHome } from './session-home';

export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  try {
    const destination = new URL(value, 'http://support-desk.local');
    const rawPath = value.split(/[?#]/, 1)[0];
    if (destination.origin !== 'http://support-desk.local' || destination.pathname !== rawPath) return null;
    const isKnownPath = destination.pathname === '/help'
      || destination.pathname === '/tickets'
      || destination.pathname === '/tickets/new'
      || destination.pathname === '/desk'
      || /^\/tickets\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(destination.pathname);
    if (!isKnownPath) return null;
    return `${destination.pathname}${destination.search}`;
  } catch {
    return null;
  }
}

export function sessionLoginDestination(returnTo: string | null | undefined, role: User['role']): string {
  return safeReturnTo(returnTo) ?? sessionHome(role);
}
