import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import {
  apiErrorSchema,
  categoryListResponseSchema,
  createTicketRequestSchema,
  orderListResponseSchema,
  ticketListQuerySchema,
  ticketListResponseSchema,
  ticketParamsSchema,
  ticketResolutionRequestSchema,
  ticketSchema,
  type CategoryListResponse,
  type CreateTicketRequest,
  type OrderListResponse,
  type Ticket,
  type TicketListQuery,
  type TicketListResponse,
  type TicketResolutionRequest,
} from '@support-desk/contracts';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { SessionGuard } from '../auth/session.guard';
import { TicketsService } from './tickets.service';

@Controller('api')
@UseGuards(SessionGuard)
@ApiCookieAuth('sid')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Post('tickets')
  @ApiCreatedResponse({
    description: 'Ticket created',
    standardSchema: ticketSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid ticket data',
    standardSchema: apiErrorSchema,
  })
  @ApiNotFoundResponse({
    description: 'Referenced category or order was not found',
    standardSchema: apiErrorSchema,
  })
  @ApiConflictResponse({
    description: 'Client request ID was already used with different ticket data',
    standardSchema: apiErrorSchema,
  })
  @ApiForbiddenResponse({
    description: 'Customer role required',
    standardSchema: apiErrorSchema,
  })
  create(
    @Req() request: AuthenticatedRequest,
    @Body({ schema: createTicketRequestSchema }) body: CreateTicketRequest,
  ): Promise<Ticket> {
    return this.tickets.create(request.user, body);
  }

  @Get('tickets')
  @ApiOkResponse({
    description: 'Tickets in the caller scope',
    standardSchema: ticketListResponseSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid query or cursor',
    standardSchema: apiErrorSchema,
  })
  list(
    @Req() request: AuthenticatedRequest,
    @Query({ schema: ticketListQuerySchema }) query: TicketListQuery,
  ): Promise<TicketListResponse> {
    return this.tickets.list(request.user, 'all', query);
  }

  @Get('tickets/mine')
  @ApiOkResponse({
    description: 'Tickets assigned to the agent or created by the customer',
    standardSchema: ticketListResponseSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid query or cursor',
    standardSchema: apiErrorSchema,
  })
  mine(
    @Req() request: AuthenticatedRequest,
    @Query({ schema: ticketListQuerySchema }) query: TicketListQuery,
  ): Promise<TicketListResponse> {
    return this.tickets.list(request.user, 'mine', query);
  }

  @Get('tickets/queue')
  @ApiOkResponse({
    description: 'Open unassigned tickets',
    standardSchema: ticketListResponseSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid query or cursor',
    standardSchema: apiErrorSchema,
  })
  @ApiForbiddenResponse({
    description: 'Agent role required',
    standardSchema: apiErrorSchema,
  })
  queue(
    @Req() request: AuthenticatedRequest,
    @Query({ schema: ticketListQuerySchema }) query: TicketListQuery,
  ): Promise<TicketListResponse> {
    return this.tickets.list(request.user, 'queue', query);
  }

  @Get('categories')
  @ApiOkResponse({
    description: 'Available ticket categories',
    standardSchema: categoryListResponseSchema,
  })
  categories(): Promise<CategoryListResponse> {
    return this.tickets.categories();
  }

  @Get('orders')
  @ApiOkResponse({
    description: 'Orders belonging to the customer',
    standardSchema: orderListResponseSchema,
  })
  @ApiForbiddenResponse({
    description: 'Customer role required',
    standardSchema: apiErrorSchema,
  })
  orders(@Req() request: AuthenticatedRequest): Promise<OrderListResponse> {
    return this.tickets.orders(request.user);
  }

  @Get('tickets/:ticketId')
  @ApiOkResponse({
    description: 'Ticket details',
    standardSchema: ticketSchema,
  })
  @ApiNotFoundResponse({
    description: 'Ticket was not found',
    standardSchema: apiErrorSchema,
  })
  get(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
  ): Promise<Ticket> {
    return this.tickets.get(request.user, params.ticketId);
  }

  @Post('tickets/:ticketId/claim')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    description: 'Ticket claimed',
    standardSchema: ticketSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid ticket ID',
    standardSchema: apiErrorSchema,
  })
  @ApiConflictResponse({
    description: 'Ticket was already claimed',
    standardSchema: apiErrorSchema,
  })
  @ApiForbiddenResponse({
    description: 'Agent role required',
    standardSchema: apiErrorSchema,
  })
  @ApiNotFoundResponse({
    description: 'Ticket was not found',
    standardSchema: apiErrorSchema,
  })
  claim(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
  ): Promise<Ticket> {
    return this.tickets.claim(request.user, params.ticketId);
  }

  @Post('tickets/:ticketId/resolution')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    description: 'Ticket status updated',
    standardSchema: ticketSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid resolution action',
    standardSchema: apiErrorSchema,
  })
  @ApiForbiddenResponse({
    description: 'This action is unavailable to the caller',
    standardSchema: apiErrorSchema,
  })
  @ApiNotFoundResponse({
    description: 'Ticket was not found',
    standardSchema: apiErrorSchema,
  })
  @ApiConflictResponse({
    description: 'The current status does not allow this action',
    standardSchema: apiErrorSchema,
  })
  updateResolution(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
    @Body({ schema: ticketResolutionRequestSchema })
    body: TicketResolutionRequest,
  ): Promise<Ticket> {
    return this.tickets.updateResolution(
      request.user,
      params.ticketId,
      body.action,
    );
  }

  @Post('tickets/:ticketId/close')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Ticket closed', standardSchema: ticketSchema })
  @ApiForbiddenResponse({
    description: 'Only the assigned agent can close this ticket',
    standardSchema: apiErrorSchema,
  })
  @ApiNotFoundResponse({
    description: 'Ticket was not found',
    standardSchema: apiErrorSchema,
  })
  close(
    @Req() request: AuthenticatedRequest,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
  ): Promise<Ticket> {
    return this.tickets.close(request.user, params.ticketId);
  }
}
