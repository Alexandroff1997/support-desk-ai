import { TicketWorkspace } from '../widgets/ticket-workspace/ticket-workspace';
import { demoMessages, demoTicket } from './demo-ticket';

export default function HomePage() {
  return (
    <TicketWorkspace ticket={demoTicket} messages={demoMessages} viewerId={demoTicket.customerId} />
  );
}
