import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import {
  apiErrorSchema,
  draftResponseSchema,
  ticketParamsSchema,
  type DraftResponse,
} from '@support-desk/contracts';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { SessionGuard } from '../auth/session.guard';
import { EventsService } from './events.service';

@Controller('api')
@UseGuards(SessionGuard)
@ApiCookieAuth('sid')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('tickets/:ticketId/draft')
  @ApiOkResponse({
    description:
      'Current draft for the ticket, or null when no current draft exists',
    standardSchema: draftResponseSchema,
  })
  @ApiForbiddenResponse({
    description: 'Agent role required',
    standardSchema: apiErrorSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid ticket ID',
    standardSchema: apiErrorSchema,
  })
  @ApiNotFoundResponse({
    description: 'Ticket was not found',
    standardSchema: apiErrorSchema,
  })
  async getDraft(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
  ): Promise<DraftResponse> {
    if (request.user.role !== 'agent') throw new ForbiddenException();
    return this.events.getDraft(params.ticketId);
  }
}
