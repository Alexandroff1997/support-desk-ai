import type { BotActionRequest, Message, Ticket } from '@support-desk/contracts';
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
  resolutionPrompt?: ReactNode;
  botControls?: ReactNode;
  handoffSummary?: ReactNode;
  botAction?: (action: BotActionRequest) => void;
  botActionPending?: boolean;
  composer: MessageComposerProps;
};

export function TicketWorkspace({
  ticket, messages, ticketList, listLink, theme, currentUserId,
  newTicketHref, sessionAction, actions, resolutionPrompt, botControls, botAction, botActionPending, handoffSummary,
  composer, earlierMessages, outgoingMessages = [], onRetry,
}: TicketWorkspaceProps) {
  const timeline = [...messages, ...outgoingMessages];
  const first = timeline.at(0);
  const last = timeline.at(-1);

  return (
    <div className="ticket-workspace" key={ticket.id}>
      <WorkspaceNavigation
        theme={theme} listLink={listLink} ticketList={ticketList}
        newTicketHref={newTicketHref} sessionAction={sessionAction}
      />
      <section aria-labelledby="ticket-subject" className="ticket-chat">
        <ChatScrollRegion
          firstId={first && messageKey(first)}
          lastId={last && messageKey(last)}
          composer={<>
            {resolutionPrompt}
            {botControls}
            <MessageComposer {...composer} />
          </>}
          header={(
            <section className="chat-heading" aria-label="Детали заявки">
              <div className="chat-title">
                <Link href={listLink.href} aria-label="К списку диалогов"><Icon name="arrowLeft" /></Link>
                <h1 id="ticket-subject">{ticket.subject}</h1>
                <div className="chat-heading-meta">
                  <span aria-live="polite"><TicketStatus status={ticket.status} /></span>
                  {ticket.orderNumber !== null && <p className="order-summary">Заказ №{ticket.orderNumber}</p>}
                </div>
              </div>
              <details className="ticket-description">
                <summary><Icon name="chevron" />Описание</summary>
                <p>{ticket.description}</p>
              </details>
              {handoffSummary}
              {actions && <div className="ticket-actions">{actions}</div>}
            </section>
          )}
        >
          {earlierMessages}
          <ChatTimeline messages={timeline} currentUserId={currentUserId} onRetry={onRetry}
            botConfirmationMessageId={ticket.botState === 'awaiting_confirmation' ? ticket.botConfirmationMessageId : undefined}
            onBotAction={botAction} botActionPending={botActionPending} />
        </ChatScrollRegion>
      </section>
    </div>
  );
}
