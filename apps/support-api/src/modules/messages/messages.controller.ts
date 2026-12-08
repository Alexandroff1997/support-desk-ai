import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  createMessageRequestSchema,
  messageHistoryQuerySchema,
  messageHistoryResponseSchema,
  messageSchema,
  sessionCookieName,
  ticketParamsSchema,
  type CreateMessageRequest,
  type MessageHistoryQuery,
  type TicketParams,
} from '@support-desk/contracts';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard';
import { MessagesService } from './messages.service';

@ApiTags('messages')
@ApiCookieAuth(sessionCookieName)
@UseGuards(SessionGuard)
@Controller('api/tickets/:ticketId/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Post()
  @ApiCreatedResponse({ standardSchema: messageSchema })
  create(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) { ticketId }: TicketParams,
    @Body({ schema: createMessageRequestSchema }) input: CreateMessageRequest,
  ) {
    return this.messages.create(request.user, ticketId, input);
  }

  @Get()
  @ApiOkResponse({ standardSchema: messageHistoryResponseSchema })
  history(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) { ticketId }: TicketParams,
    @Query({ schema: messageHistoryQuerySchema }) query: MessageHistoryQuery,
  ) {
    return this.messages.history(request.user, ticketId, query);
  }
}
