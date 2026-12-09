import type { User } from '@support-desk/contracts';

export function sessionHome(role: User['role']): '/desk' | '/tickets' {
  return role === 'agent' ? '/desk' : '/tickets';
}
