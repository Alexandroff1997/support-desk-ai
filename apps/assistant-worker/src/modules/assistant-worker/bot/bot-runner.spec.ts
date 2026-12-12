import type { AssistantTicketContext } from '@support-desk/contracts';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/env.schema';
import { FixtureAssistantModel } from '../model/fixture-assistant-model';
import {
  declinesSolution,
  offeredSourceIds,
  deriveConversationTurn,
} from './conversation-turn';
import { BotRunnerService } from './bot-runner.service';

const source = {
  sourceId: 'shipping-times',
  title: 'Сроки доставки',
  text: 'Стандартная доставка занимает от 2 до 5 рабочих дней.',
};

const context: AssistantTicketContext = {
  ticketId: '00000000-0000-4000-8000-000000000001',
  subject: 'Доставка',
  description: 'Когда придёт заказ?',
  orderNumber: null,
  triggerSeq: 2,
  messages: [
    {
      id: '00000000-0000-4000-8000-000000000002',
      ticketId: '00000000-0000-4000-8000-000000000001',
      authorId: '00000000-0000-4000-8000-000000000003',
      authorRole: 'bot',
      clientMessageId: '00000000-0000-4000-8000-000000000004',
      seq: 1,
      text: source.text,
      botSolution: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: '00000000-0000-4000-8000-000000000005',
      ticketId: '00000000-0000-4000-8000-000000000001',
      authorId: '00000000-0000-4000-8000-000000000006',
      authorRole: 'customer',
      clientMessageId: '00000000-0000-4000-8000-000000000007',
      seq: 2,
      text: 'Когда придёт заказ?',
      createdAt: '2026-01-01T00:00:01.000Z',
    },
  ],
};

describe('bot safety decisions', () => {
  it.each(['Нет, не помогло', 'Всё ещё не работает', 'No, that did not help'])(
    'recognizes a declined proposed solution: %s',
    (text) => {
      expect(declinesSolution(text)).toBe(true);
    },
  );

  it('does not offer a KB source already marked as a bot solution', () => {
    expect(offeredSourceIds(context, [source])).toEqual(
      new Set([source.sourceId]),
    );
  });

  it('combines consecutive customer messages after the latest bot response', () => {
    const turn = deriveConversationTurn(
      {
        ...context,
        messages: [
          {
            ...context.messages[0],
            authorRole: 'customer',
            text: 'Я оплатил заказ.',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000008',
            authorRole: 'bot',
            seq: 2,
            text: 'Что именно произошло?',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000009',
            seq: 3,
            text: 'Не проходит оплата.',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000010',
            seq: 4,
            text: 'Появляется ошибка.',
          },
        ],
      },
      false,
    );

    expect(turn.question).toBe(
      'Я оплатил заказ.\nНе проходит оплата.\nПоявляется ошибка.',
    );
    expect(turn.retrievalQuery).toContain('Не проходит оплата.');
    expect(turn.history).toHaveLength(3);
  });

  it('retrieves an alternative using the issue that preceded a declined solution', () => {
    const turn = deriveConversationTurn(
      {
        ...context,
        messages: [
          {
            ...context.messages[0],
            authorRole: 'customer',
            text: 'Оплата картой отклонена.',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000008',
            authorRole: 'bot',
            seq: 2,
            text: source.text,
            botSolution: true,
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000009',
            seq: 3,
            text: 'Нет, не помогло.',
          },
        ],
      },
      true,
    );

    expect(turn.retrievalQuery).toContain('Оплата картой отклонена.');
    expect(turn.question).toContain('Нет, не помогло.');
  });

  it('uses a bare order number supplied after an order-number clarification', () => {
    const turn = deriveConversationTurn(
      {
        ...context,
        messages: [
          {
            ...context.messages[0],
            authorRole: 'customer',
            text: 'Где мой заказ?',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000008',
            authorRole: 'bot',
            seq: 2,
            text: 'Уточните, пожалуйста, номер заказа.',
          },
          {
            ...context.messages[1],
            id: '00000000-0000-4000-8000-000000000009',
            seq: 3,
            text: '1042',
          },
        ],
      },
      false,
    );

    expect(turn.orderNumber).toBe(1042);
    expect(turn.retrievalQuery).toContain('Где мой заказ?');
  });

  it.each([undefined, true] as const)(
    'does not look up delivery status for an order number supplied for a return',
    (botSolution) => {
      const turn = deriveConversationTurn(
        {
          ...context,
          description: 'Хочу вернуть товар',
          messages: [
            {
              ...context.messages[0],
              authorRole: 'customer',
              botSolution: undefined,
              text: 'Хочу вернуть товар',
            },
            {
              ...context.messages[1],
              authorRole: 'bot',
              seq: 2,
              text: 'Для оформления нужен номер заказа.',
              botSolution,
            },
            { ...context.messages[1], seq: 3, text: '1042' },
          ],
        },
        Boolean(botSolution),
      );

      expect(turn.orderNumber).toBeNull();
      expect(turn.orderNumberAnswered).toBe(false);
    },
  );

  it('fixture mode returns only exact trusted knowledge text', async () => {
    const model = new FixtureAssistantModel();
    await expect(
      model.botTurn({
        question: 'Когда придёт заказ?',
        ticket: { subject: 'Доставка', description: 'Когда придёт заказ?' },
        history: [],
        sources: [source],
      }),
    ).resolves.toEqual({
      model: 'fixture-policy-v1',
      decision: { action: 'solution', text: source.text },
    });
  });

  it('aborts generation on shutdown and leaves the claimed lease for the watchdog', async () => {
    const configValues: Partial<AppConfig> = {
      AI_MODE: 'fixture',
      ASSISTANT_API_TOKEN: 'a'.repeat(32),
    };
    const config = {
      get: (name: keyof AppConfig) => configValues[name],
    } as ConfigService<AppConfig, true>;
    const completeBot = jest.fn();
    const support = { completeBot };
    const find = jest.fn(
      (_model: unknown, _query: string, signal?: AbortSignal) =>
        new Promise<never>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const runner = new BotRunnerService(
      config,
      support as never,
      { find } as never,
    );
    const internals = runner as unknown as {
      process: (job: {
        leaseId: string;
        timeoutMs: number;
        failedSolutions: number;
        awaitingConfirmation: boolean;
        context: AssistantTicketContext;
      }) => Promise<void>;
      stop: AbortController;
    };
    const process = internals.process({
      leaseId: '00000000-0000-4000-8000-000000000002',
      timeoutMs: 10_000,
      failedSolutions: 0,
      awaitingConfirmation: false,
      context,
    });
    await Promise.resolve();
    expect(find).toHaveBeenCalledTimes(1);
    expect(find).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.any(AbortSignal),
      true,
    );
    internals.stop.abort();
    await process;
    expect(completeBot).not.toHaveBeenCalled();
  });
});
