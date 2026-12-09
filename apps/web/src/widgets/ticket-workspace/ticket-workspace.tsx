import type { Message, Ticket } from '@support-desk/contracts';
import Link from 'next/link';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';
import { ChatScrollRegion } from '../../features/chat/ui/chat-scroll-region';
import { ChatTimeline } from '../../features/chat/ui/chat-timeline';
import { MessageComposer } from '../../features/chat/ui/message-composer';
import { parseTheme, themeCookieName } from '../../features/theme/model/theme-cookie';
import { Icon } from '../../shared/ui/icon';
import { WorkspaceNavigation } from '../workspace-navigation/workspace-navigation';
import { ViewButton, WorkspaceView } from './workspace-view';

type NavigationLink = { href: string; label: string };

type TicketWorkspaceProps = {
  ticket: Ticket;
  orderDetails: string[];
  messages: readonly Message[];
  ticketList: ReactNode;
  listLink: NavigationLink;
  roleLink: NavigationLink;
  draft?: { text: string; source?: string } | null;
};

export async function TicketWorkspace({ ticket, messages, ticketList, listLink, roleLink, orderDetails, draft }: TicketWorkspaceProps) {
  const theme = parseTheme((await cookies()).get(themeCookieName)?.value);
  const metadata = ticket.orderNumber === null ? [] : [`Заказ №${ticket.orderNumber}`, ...orderDetails];

  return (
    <WorkspaceView key={ticket.id}>
      <WorkspaceNavigation
        theme={theme} listLink={listLink} roleLink={roleLink} ticketList={ticketList}
        ticketDetails={<ViewButton view="ticket">Заявка</ViewButton>}
      />
      <section aria-labelledby="ticket-subject" className="ticket-chat">
        <div role="group" aria-label="Представление диалога" className="view-switch">
          <ViewButton view="chat">Диалог</ViewButton>
          <ViewButton view="ticket">Заявка</ViewButton>
        </div>
        <header className="chat-heading">
          <div className="chat-title">
            <Link href={listLink.href} aria-label="К списку диалогов"><Icon name="arrowLeft" /></Link>
            <h1 id="ticket-subject">{ticket.subject}</h1>
          </div>
          {metadata.length > 0 && <p className="order-summary">{metadata.join('  ·  ')}</p>}
        </header>
        <div className="conversation workspace-pattern">
          <ChatScrollRegion firstId={messages.at(0)?.id} lastId={messages.at(-1)?.id}>
            <ChatTimeline messages={messages} />
          </ChatScrollRegion>
          <MessageComposer draft={draft} />
        </div>
        <section className="ticket-details" aria-label="Детали заявки">
          <h2>Детали заявки</h2>
          <TicketStatus status={ticket.status} />
          <p>{ticket.description}</p>
          <ViewButton view="chat" className="app-action cursor-pointer bg-selection text-foreground hover:bg-panel">Вернуться в диалог</ViewButton>
        </section>
      </section>
    </WorkspaceView>
  );
}
