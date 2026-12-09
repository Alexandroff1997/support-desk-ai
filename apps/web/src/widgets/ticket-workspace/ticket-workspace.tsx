import type { Message, Ticket } from '@support-desk/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';
import { messageKey, type OutgoingMessage } from '../../features/chat/model/message-history';
import { ChatScrollRegion } from '../../features/chat/ui/chat-scroll-region';
import { ChatTimeline } from '../../features/chat/ui/chat-timeline';
import { MessageComposer, type MessageComposerProps } from '../../features/chat/ui/message-composer';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { Icon } from '../../shared/ui/icon';
import { WorkspaceNavigation } from '../workspace-navigation/workspace-navigation';
import { ViewButton, WorkspaceView } from './workspace-view';

type NavigationLink = { href: string; label: string };

type TicketWorkspaceProps = {
  ticket: Ticket;
  orderDetails: string[];
  messages: readonly Message[];
  outgoingMessages?: readonly OutgoingMessage[];
  onRetry?: (message: OutgoingMessage) => void;
  earlierMessages?: ReactNode;
  ticketList: ReactNode;
  listLink: NavigationLink;
  roleLink?: NavigationLink;
  theme: Theme;
  newTicketHref?: string;
  sessionAction?: ReactNode;
  actions?: ReactNode;
  managed?: boolean;
  composer?: MessageComposerProps;
  draft?: { text: string; source?: string } | null;
};

export function TicketWorkspace({
  ticket, messages, ticketList, listLink, roleLink, orderDetails, draft, theme,
  newTicketHref, sessionAction, actions, managed, composer, earlierMessages, outgoingMessages = [], onRetry,
}: TicketWorkspaceProps) {
  const metadata = ticket.orderNumber === null ? [] : [`Заказ №${ticket.orderNumber}`, ...orderDetails];
  const timeline = [...messages, ...outgoingMessages];
  const first = timeline.at(0);
  const last = timeline.at(-1);

  return (
    <WorkspaceView key={ticket.id}>
      <WorkspaceNavigation
        theme={theme} listLink={listLink} roleLink={roleLink} ticketList={ticketList}
        newTicketHref={newTicketHref} sessionAction={sessionAction}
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
          {managed && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <TicketStatus status={ticket.status} />
            </div>
          )}
        </header>
        <div className="conversation workspace-pattern" tabIndex={-1}>
          <ChatScrollRegion firstId={first && messageKey(first)} lastId={last && messageKey(last)}>
            {earlierMessages}
            <ChatTimeline messages={timeline} onRetry={onRetry} />
          </ChatScrollRegion>
          <MessageComposer draft={draft} {...composer} />
        </div>
        <section className="ticket-details" aria-label="Детали заявки" tabIndex={-1}>
          <h2>Детали заявки</h2>
          <TicketStatus status={ticket.status} />
          <p>{ticket.description}</p>
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            <ViewButton view="chat" className="app-action cursor-pointer bg-selection text-foreground hover:bg-panel">Вернуться в диалог</ViewButton>
          </div>
        </section>
      </section>
    </WorkspaceView>
  );
}
