export type DemoRole = 'customer' | 'operator';

export function isDemoRole(role: string): role is DemoRole {
  return role === 'customer' || role === 'operator';
}

export function demoListHref(role: DemoRole) {
  return `/demo/${role}`;
}

export function demoTicketHref(role: DemoRole, ticketId: string) {
  return `${demoListHref(role)}/${ticketId}`;
}

export function demoListLabel(role: DemoRole) {
  return role === 'operator' ? 'Очередь' : 'Мои заявки';
}
