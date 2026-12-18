import type { Ticket } from '@support-desk/contracts';
import './ticket-status.css';

const statusLabels: Record<Ticket['status'], string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  resolved: 'Ответ дан',
  closed: 'Закрыта',
};

export function TicketStatus({ status }: { status: Ticket['status'] }) {
  return (
    <span className={`ticket-status ticket-status--${status}`}>
      {statusLabels[status]}
    </span>
  );
}
