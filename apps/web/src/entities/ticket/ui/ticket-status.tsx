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
      <StatusIcon status={status} />
      {statusLabels[status]}
    </span>
  );
}

function StatusIcon({ status }: { status: Ticket['status'] }) {
  return (
    <svg aria-hidden="true" className="ticket-status__icon" fill="none" viewBox="0 0 16 16" focusable="false">
      {status === 'open' && <circle cx="8" cy="8" r="5.5" />}
      {status === 'in_progress' && (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 4.5V8l2.25 1.5" />
        </>
      )}
      {status === 'resolved' && <path d="m3.25 8.25 3.1 3.1 6.4-6.7" />}
      {status === 'closed' && (
        <>
          <rect x="3.25" y="7" width="9.5" height="6.25" rx="1.25" />
          <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />
        </>
      )}
    </svg>
  );
}
