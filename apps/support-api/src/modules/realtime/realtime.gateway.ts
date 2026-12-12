import {
  ForbiddenException,
  Logger,
  NotFoundException,
  UnauthorizedException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from '@nestjs/websockets';
import {
  socketEvents,
  ticketSubscriptionSchema,
  type Draft,
  type Message,
  type SocketTicketStatusChanged,
  type TicketSubscriptionAck,
} from '@support-desk/contracts';
import type { Server, Socket } from 'socket.io';
import type { AppConfig } from '../../config/env.schema';
import { AuthService, type AuthenticatedSession } from '../auth/auth.service';
import { TicketsService } from '../tickets/tickets.service';
import { PresenceService, presenceRefreshMs } from './presence.service';

type ClientEvents = {
  [socketEvents.subscribe]: (
    input: unknown,
    ack: (value: TicketSubscriptionAck) => void,
  ) => void;
};
type ServerEvents = {
  [socketEvents.ticketStatusChanged]: (event: SocketTicketStatusChanged) => void;
  [socketEvents.ticketQueueChanged]: () => void;
  [socketEvents.messageCreated]: (message: Message) => void;
  [socketEvents.draftUpdated]: (draft: Draft) => void;
};
type SocketData = {
  session?: AuthenticatedSession;
  expiry?: NodeJS.Timeout;
  refresh?: NodeJS.Timeout;
};
type RealtimeSocket = Socket<
  ClientEvents,
  ServerEvents,
  Record<never, never>,
  SocketData
>;
type RealtimeServer = Server<
  ClientEvents,
  ServerEvents,
  Record<never, never>,
  SocketData
>;

const sessionRoom = (id: string) => `session:${id}`;
const ticketRoom = (id: string) => `ticket:${id}`;
const draftRoom = (id: string) => `ticket:${id}:draft`;
const agentRoom = 'agents';

@WebSocketGateway({ maxHttpBufferSize: 16_384 })
export class RealtimeGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly logger = new Logger(RealtimeGateway.name);
  private server?: RealtimeServer;
  private unsubscribe?: () => void;
  private unsubscribeTicketStatus?: () => void;

  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly tickets: TicketsService,
    private readonly presence: PresenceService,
  ) {}

  afterInit(server: RealtimeServer): void {
    this.server = server;
    const origins = this.config.get('ALLOWED_ORIGINS', { infer: true });
    server.use((socket, next) => {
      const origin = socket.request.headers.origin;
      if (!origin || !origins.includes(origin))
        return next(new Error('FORBIDDEN'));
      const token = this.auth.getTokenFromRequest(socket.request);
      void this.auth.authenticateSession(token).then(
        (session) => {
          socket.data.session = session;
          next();
        },
        (error: unknown) => {
          if (!(error instanceof UnauthorizedException))
            this.logger.warn('Session lookup failed during handshake');
          next(new Error('UNAUTHENTICATED'));
        },
      );
    });
    this.unsubscribeTicketStatus = this.tickets.onStatusChanged((ticketId, queueChanged) =>
      this.publishTicketStatus(ticketId, queueChanged),
    );
    this.unsubscribe = this.auth.onSessionRevoked((id) =>
      server.in(sessionRoom(id)).disconnectSockets(true),
    );
  }

  async handleConnection(socket: RealtimeSocket): Promise<void> {
    const session = socket.data.session;
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      socket.disconnect(true);
      return;
    }
    await socket.join(sessionRoom(session.id));
    try {
      // Check after joining so a concurrent logout cannot miss this connection.
      await this.auth.authenticateSession(
        this.auth.getTokenFromRequest(socket.request),
      );
    } catch {
      socket.disconnect(true);
      return;
    }
    if (!socket.connected) return;
    socket.data.expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, session.expiresAt.getTime() - Date.now()),
    ).unref();
    if (session.user.role === 'agent') {
      await socket.join(agentRoom);
      const refresh = () => {
        void this.presence.refresh(session.user.id, socket.id);
      };
      refresh();
      socket.data.refresh = setInterval(refresh, presenceRefreshMs).unref();
    }
  }

  handleDisconnect(socket: RealtimeSocket): void {
    clearTimeout(socket.data.expiry);
    clearInterval(socket.data.refresh);
    const user = socket.data.session?.user;
    if (user?.role === 'agent') void this.presence.remove(user.id, socket.id);
  }

  @SubscribeMessage(socketEvents.subscribe)
  async subscribe(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<TicketSubscriptionAck> {
    const input = ticketSubscriptionSchema.safeParse(body);
    if (!input.success)
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid subscription' },
      };
    try {
      const session = await this.auth.authenticateSession(
        this.auth.getTokenFromRequest(socket.request),
      );
      const ticket = await this.tickets.get(session.user, input.data.ticketId);
      if (!socket.connected || session.expiresAt.getTime() <= Date.now())
        throw new UnauthorizedException();
      await socket.join(ticketRoom(ticket.id));
      if (session.user.role === 'agent')
        await socket.join(draftRoom(ticket.id));
      return { ok: true, ticketId: ticket.id };
    } catch (error) {
      if (error instanceof NotFoundException)
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'Resource not found' },
        };
      if (error instanceof UnauthorizedException)
        return {
          ok: false,
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Authentication required',
          },
        };
      if (error instanceof ForbiddenException)
        return {
          ok: false,
          error: { code: 'FORBIDDEN', message: 'Access denied' },
        };
      this.logger.warn('Ticket subscription failed');
      return {
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      };
    }
  }

  publishMessage(message: Message): void {
    this.server
      ?.to(ticketRoom(message.ticketId))
      .emit(socketEvents.messageCreated, message);
  }

  publishTicketStatus(ticketId: string, queueChanged = false): void {
    this.server?.to(ticketRoom(ticketId)).emit(socketEvents.ticketStatusChanged, { ticketId });
    if (queueChanged) this.server?.to(agentRoom).emit(socketEvents.ticketQueueChanged);
  }

  publishDraft(draft: Draft): void {
    this.server
      ?.to(draftRoom(draft.ticketId))
      .emit(socketEvents.draftUpdated, draft);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribeTicketStatus?.();
    this.server?.disconnectSockets(true);
  }
}
