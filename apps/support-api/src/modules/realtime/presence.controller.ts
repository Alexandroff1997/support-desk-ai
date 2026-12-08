import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse } from '@nestjs/swagger';
import {
  agentPresenceSchema,
  sessionCookieName,
  ticketParamsSchema,
  type AgentPresence,
  type TicketParams,
} from '@support-desk/contracts';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard';
import { TicketsService } from '../tickets/tickets.service';
import { PresenceService } from './presence.service';

@Controller('api/tickets/:ticketId/presence')
@UseGuards(SessionGuard)
@ApiCookieAuth(sessionCookieName)
export class PresenceController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly presence: PresenceService,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: agentPresenceSchema })
  async get(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: TicketParams,
  ): Promise<AgentPresence> {
    const { assigneeId } = await this.tickets.get(
      request.user,
      params.ticketId,
    );
    return {
      agentId: assigneeId,
      online: assigneeId ? await this.presence.isOnline(assigneeId) : null,
    };
  }
}
