import type { Ticket } from '@support-desk/contracts';

const statusLabels: Record<Ticket['status'], string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  resolved: 'Решена',
  closed: 'Закрыта',
};

export function TicketStatus({ status }: { status: Ticket['status'] }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-message-outgoing px-3 py-1 text-sm font-semibold text-action">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {statusLabels[status]}
    </span>
  );
}
