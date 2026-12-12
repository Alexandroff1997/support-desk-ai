import { timingSafeEqual, createHash } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { botCompleteRequestSchema, ticketParamsSchema, type BotCompleteRequest } from '@support-desk/contracts';
import { z } from 'zod';
import type { Request, Response } from 'express';
import type { AppConfig } from '../../config/env.schema';
import { BotService } from '../bot/bot.service';
import { InternalService } from './internal.service';

const uuidSchema = z.string().uuid();
const internalMessageIdQuerySchema = z
  .object({ sourceMessageId: uuidSchema })
  .strict();
const authorizationTokenPattern = /^[A-Za-z0-9._~-]{32,}$/;
const maxOrderNumber = 2_147_483_647;

@Controller('internal/assistant')
@ApiExcludeController()
export class InternalController {
  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    private readonly internal: InternalService,
    private readonly bot: BotService,
  ) {}

  @Post('bot/claim')
  @HttpCode(HttpStatus.OK)
  claimBotJob(@Req() request: Request) {
    this.authorize(request);
    if (request.headers.origin) throw new BadRequestException();
    return this.bot.claim();
  }

  @Post('bot/complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  async completeBotJob(
    @Req() request: Request,
    @Body({ schema: botCompleteRequestSchema }) body: BotCompleteRequest,
  ): Promise<void> {
    this.authorize(request);
    if (request.headers.origin) throw new BadRequestException();
    await this.bot.complete(body);
  }

  @Get('tickets/:ticketId/context')
  async getTicketContext(
    @Req() request: Request,
    @Param({ schema: ticketParamsSchema }) params: { ticketId: string },
    @Query({ schema: internalMessageIdQuerySchema })
    query: {
      sourceMessageId: string;
    },
  ) {
    this.authorize(request);
    return this.internal.getTicketContext(
      params.ticketId,
      query.sourceMessageId,
    );
  }

  @Post('mcp')
  @HttpCode(HttpStatus.OK)
  async mcp(@Req() request: Request, @Res() response: Response): Promise<void> {
    this.authorize(request);
    if (request.headers.origin) throw new BadRequestException();

    const ticketId = this.headerUuid(request, 'x-ticket-id');
    const sourceMessageId = this.headerUuid(request, 'x-source-message-id');
    const server = new McpServer({
      name: 'support-desk-assistant',
      version: '1.0.0',
    });
    server.registerTool(
      'getOrderStatus',
      {
        description: 'Get the status of an order owned by this ticket customer',
        annotations: { readOnlyHint: true },
        inputSchema: {
          orderNumber: z.number().int().positive().max(maxOrderNumber),
        },
      },
      async ({ orderNumber }) => {
        const result = await this.internal.getOrderStatus(
          ticketId,
          sourceMessageId,
          orderNumber,
        );
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          structuredContent: result,
        };
      },
    );

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } finally {
      await transport.close();
      await server.close();
    }
  }

  @Get('mcp')
  @HttpCode(HttpStatus.METHOD_NOT_ALLOWED)
  @Header('Allow', 'POST')
  mcpStream(@Req() request: Request): void {
    this.authorize(request);
  }

  private authorize(request: Request): void {
    const expected = this.config.get('ASSISTANT_API_TOKEN', { infer: true });
    const authorization = request.headers.authorization;
    const provided =
      typeof authorization === 'string'
        ? /^Bearer ([A-Za-z0-9._~-]{32,})$/.exec(authorization)?.[1]
        : undefined;
    if (!expected || !authorizationTokenPattern.test(expected) || !provided) {
      throw new UnauthorizedException();
    }

    const expectedHash = createHash('sha256').update(expected).digest();
    const providedHash = createHash('sha256').update(provided).digest();
    if (!timingSafeEqual(expectedHash, providedHash)) {
      throw new UnauthorizedException();
    }
  }

  private headerUuid(request: Request, name: string): string {
    const value = request.header(name);
    const result = uuidSchema.safeParse(value);
    if (!result.success) throw new BadRequestException();
    return result.data;
  }
}
