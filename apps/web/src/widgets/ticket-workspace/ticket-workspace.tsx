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
  currentUserId: string;
  messages: readonly Message[];
  outgoingMessages?: readonly OutgoingMessage[];
  onRetry?: (message: OutgoingMessage) => void;
  earlierMessages?: ReactNode;
  ticketList: ReactNode;
  listLink: NavigationLink;
  theme: Theme;
  newTicketHref?: string;
  sessionAction: ReactNode;
  actions?: ReactNode;
  composer: MessageComposerProps;
};

export function TicketWorkspace({
  ticket, messages, ticketList, listLink, theme, currentUserId,
  newTicketHref, sessionAction, actions, composer, earlierMessages, outgoingMessages = [], onRetry,
}: TicketWorkspaceProps) {
  const timeline = [...messages, ...outgoingMessages];
  const first = timeline.at(0);
  const last = timeline.at(-1);

  return (
    <WorkspaceView key={ticket.id}>
      <WorkspaceNavigation
        theme={theme} listLink={listLink} ticketList={ticketList}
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
            <div className="chat-title-copy">
              <p className="chat-eyebrow"><Icon name="ticket" />Заявка</p>
              <h1 id="ticket-subject">{ticket.subject}</h1>
            </div>
          </div>
          <div className="chat-heading-meta">
            <TicketStatus status={ticket.status} />
            {ticket.orderNumber !== null && <p className="order-summary">Заказ №{ticket.orderNumber}</p>}
          </div>
        </header>
        <ChatScrollRegion firstId={first && messageKey(first)} lastId={last && messageKey(last)} composer={<MessageComposer {...composer} />}>
          {earlierMessages}
          <ChatTimeline messages={timeline} currentUserId={currentUserId} onRetry={onRetry} />
        </ChatScrollRegion>
        <section className="ticket-details" aria-label="Детали заявки" tabIndex={-1}>
          <div className="ticket-description">
            <h2>Описание</h2>
            <p>{ticket.description}</p>
          </div>
          <div className="ticket-details-actions">
            {actions}
            <ViewButton view="chat" className="app-action cursor-pointer gap-2 border-border bg-surface text-foreground hover:bg-selection"><Icon name="chat" className="size-4" />Вернуться в диалог</ViewButton>
          </div>
        </section>
      </section>
    </WorkspaceView>
  );
}
