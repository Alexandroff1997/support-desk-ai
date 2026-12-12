import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  assistantTicketContextSchema,
  botClaimResponseSchema,
  type BotClaimResponse,
  type BotCompleteRequest,
  orderToolResultSchema,
  type AssistantTicketContext,
  type OrderToolResult,
} from '@support-desk/contracts';
import type { AppConfig } from '../../config/env.schema';
import { AssistantFailure } from './assistant-model';
import { externalRequestSignal } from './draft-attempt';
import type { DraftJob } from './draft-job.repository';

@Injectable()
export class SupportClient {
  private readonly baseUrl: string;
  private readonly token?: string;

  constructor(config: ConfigService<AppConfig, true>) {
    this.baseUrl = config.get('ASSISTANT_API_URL', { infer: true });
    this.token = config.get('ASSISTANT_API_TOKEN', { infer: true });
  }

  async context(
    job: DraftJob,
    signal?: AbortSignal,
  ): Promise<AssistantTicketContext> {
    const url = new URL(
      `/internal/assistant/tickets/${job.ticketId}/context`,
      this.baseUrl,
    );
    url.searchParams.set('sourceMessageId', job.sourceMessageId);
    try {
      const response = await fetch(url, {
        headers: { Authorization: this.authorization },
        redirect: 'error',
        signal: externalRequestSignal(3_000, signal),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new AssistantFailure(
          `Context HTTP ${response.status}`,
          response.status === 429 || response.status >= 500,
        );
      }
      const context = assistantTicketContextSchema.parse(await response.json());
      const trigger = context.messages.at(-1);
      if (
        context.ticketId !== job.ticketId ||
        trigger?.id !== job.sourceMessageId ||
        trigger.seq !== context.triggerSeq ||
        context.messages.some(
          (message, index, all) =>
            message.ticketId !== job.ticketId ||
            message.seq > context.triggerSeq ||
            (index > 0 && all[index - 1].seq >= message.seq),
        )
      ) {
        throw new AssistantFailure('Invalid ticket context', false);
      }
      return context;
    } catch (error) {
      if (error instanceof AssistantFailure) throw error;
      throw new AssistantFailure('Context unavailable', true);
    }
  }

  async claimBot(signal?: AbortSignal): Promise<BotClaimResponse['job']> {
    const url = new URL('/internal/assistant/bot/claim', this.baseUrl);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: this.authorization },
        redirect: 'error',
        signal: externalRequestSignal(3_000, signal),
      });
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new AssistantFailure(
          `Bot claim HTTP ${response.status}`,
          response.status === 429 || response.status >= 500,
        );
      }
      return botClaimResponseSchema.parse(await response.json()).job;
    } catch (error) {
      if (error instanceof AssistantFailure) throw error;
      throw new AssistantFailure('Bot claim unavailable', true);
    }
  }

  async completeBot(
    request: BotCompleteRequest,
    signal?: AbortSignal,
  ): Promise<void> {
    const url = new URL('/internal/assistant/bot/complete', this.baseUrl);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: this.authorization,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
        redirect: 'error',
        signal: externalRequestSignal(3_000, signal),
      });
      if (response.status !== 204) {
        await response.body?.cancel();
        throw new AssistantFailure(
          `Bot completion HTTP ${response.status}`,
          response.status === 429 || response.status >= 500,
        );
      }
    } catch (error) {
      if (error instanceof AssistantFailure) throw error;
      throw new AssistantFailure('Bot completion unavailable', true);
    }
  }

  async orderStatus(
    job: Pick<DraftJob, 'ticketId' | 'sourceMessageId'>,
    orderNumber: number,
    signal?: AbortSignal,
  ): Promise<OrderToolResult> {
    const client = new Client({
      name: 'support-desk-assistant-worker',
      version: '1.0.0',
    });
    const timeout = externalRequestSignal(5_000, signal);
    const transport = new StreamableHTTPClientTransport(
      new URL('/internal/assistant/mcp', this.baseUrl),
      {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            redirect: 'error',
            signal: init?.signal
              ? AbortSignal.any([timeout, init.signal])
              : timeout,
          }),
        requestInit: {
          headers: {
            Authorization: this.authorization,
            'X-Ticket-Id': job.ticketId,
            'X-Source-Message-Id': job.sourceMessageId,
          },
        },
      },
    );
    try {
      await client.connect(transport, { signal: timeout });
      const result = await client.callTool(
        {
          name: 'getOrderStatus',
          arguments: { orderNumber },
        },
        undefined,
        { signal: timeout },
      );
      if (result.isError) throw new AssistantFailure('Order tool failed', true);
      const order = orderToolResultSchema.parse(result.structuredContent);
      if ('orderNumber' in order && order.orderNumber !== orderNumber)
        throw new AssistantFailure('Invalid order tool result', true);
      return order;
    } catch (error) {
      if (error instanceof AssistantFailure) throw error;
      throw new AssistantFailure('Order tool unavailable', true);
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  private get authorization(): string {
    if (!this.token)
      throw new AssistantFailure('Assistant API token is missing', false);
    return `Bearer ${this.token}`;
  }
}
