import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse } from '@nestjs/swagger';
import {
  botActionRequestSchema,
  sessionCookieName,
  ticketParamsSchema,
  ticketSchema,
  type BotActionRequest,
  type TicketParams,
} from '@support-desk/contracts';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard';
import { BotService } from './bot.service';

@Controller('api/tickets/:ticketId/bot-action')
@UseGuards(SessionGuard)
@ApiCookieAuth(sessionCookieName)
export class BotController {
  constructor(private readonly bot: BotService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ standardSchema: ticketSchema })
  action(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) { ticketId }: TicketParams,
    @Body({ schema: botActionRequestSchema }) body: BotActionRequest,
  ) {
    return this.bot.action(request.user, ticketId, body);
  }
}
