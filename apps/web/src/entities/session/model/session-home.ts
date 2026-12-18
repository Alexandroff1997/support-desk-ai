import type { User } from '@support-desk/contracts';

export function sessionHome(role: User['role']): '/desk' | '/help' {
  return role === 'agent' ? '/desk' : '/help';
}
