import type { AssistantTicketContext } from '@support-desk/contracts';
import { expectedOrderNumber, isOrderStatusQuestion } from '../model/order-status';
import { type BotTurnInput } from '../model/assistant-model';

export function declinesSolution(text: string): boolean {
  return /^(?:нет(?=$|[\s,.!?])|не помог(?:ло|ла|ли)?(?=$|[\s,.!?])|не реш(?:ено|илось|ил)?(?=$|[\s,.!?])|всё ещё не работает(?=$|[\s,.!?])|не сработал(?:о|а|и)?(?=$|[\s,.!?])|does not help\b|did not help\b|no\b)/iu.test(
    text.trim(),
  );
}

type ContextMessage = AssistantTicketContext['messages'][number];

export interface DerivedBotTurn {
  question: string;
  retrievalQuery: string;
  history: BotTurnInput['history'];
  orderNumber: number | null;
  orderNumberAnswered: boolean;
}

function joinedCustomerMessages(messages: ContextMessage[]): string {
  return messages
    .filter(({ authorRole }) => authorRole === 'customer')
    .map(({ text }) => text.trim())
    .filter(Boolean)
    .join('\n');
}

export function deriveConversationTurn(
  context: AssistantTicketContext,
  awaitingConfirmation: boolean,
): DerivedBotTurn {
  const messages = context.messages.slice(-30);
  const trigger = messages.at(-1);
  if (!trigger)
    return {
      question: '',
      retrievalQuery: '',
      history: [],
      orderNumber: null,
      orderNumberAnswered: false,
    };
  const latestBotIndex = messages.findLastIndex(
    ({ authorRole }) => authorRole === 'bot',
  );
  const latestBot = latestBotIndex >= 0 ? messages[latestBotIndex] : undefined;
  const previousBotIndex =
    latestBotIndex > 0
      ? messages.findLastIndex(
          ({ authorRole }, index) =>
            authorRole === 'bot' && index < latestBotIndex,
        )
      : -1;
  const currentCustomerText = joinedCustomerMessages(
    messages.slice(latestBotIndex + 1),
  );
  const previousCustomerText = joinedCustomerMessages(
    messages.slice(previousBotIndex + 1, latestBotIndex),
  );
  const history = messages.slice(0, -1).map(({ authorRole, text }) => ({
    authorRole,
    text: text.slice(0, 1200),
  }));

  const bareOrderNumber = /^\s*(?:№|#)?\s*\d{1,10}\s*$/u.test(trigger.text);
  const previousIssue = previousCustomerText || context.description;
  if (
    latestBot &&
    !latestBot.botSolution &&
    /номер(?:а)? заказа/iu.test(latestBot.text) &&
    bareOrderNumber &&
    isOrderStatusQuestion(previousIssue)
  ) {
    const orderNumber = expectedOrderNumber({
      question: `Заказ № ${trigger.text}`,
      linkedOrderNumber: null,
    });
    const retrievalQuery = `${context.subject}\n${context.description}\n${previousIssue}`;
    const answer = `Ответ на уточнение: ${trigger.text.trim()}`;
    return {
      question: `${previousIssue}\n${answer}`,
      retrievalQuery,
      history,
      orderNumber,
      orderNumberAnswered: true,
    };
  }

  if (awaitingConfirmation && declinesSolution(trigger.text)) {
    const solutionIndex = messages.findLastIndex(
      (message) => message.authorRole === 'bot' && message.botSolution,
    );
    const issue =
      joinedCustomerMessages(messages.slice(0, solutionIndex)) ||
      context.description;
    return {
      question: `${issue}\nОтвет клиента: ${currentCustomerText || trigger.text}`,
      retrievalQuery: `${context.subject}\n${context.description}\n${issue}`,
      history,
      orderNumber: null,
      orderNumberAnswered: false,
    };
  }

  const isClarifying =
    latestBot &&
    !latestBot.botSolution &&
    (latestBot.text.includes('?') ||
      /уточните|подскажите/iu.test(latestBot.text));
  const question = [
    isClarifying ? previousCustomerText : '',
    currentCustomerText || trigger.text,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    question,
    retrievalQuery: `${context.subject}\n${context.description}\n${question}`,
    history,
    orderNumber: null,
    orderNumberAnswered: false,
  };
}

export function offeredSourceIds(
  context: AssistantTicketContext,
  sources: { sourceId: string; text: string }[],
): Set<string> {
  const botSolutions = context.messages.filter(
    (message) => message.authorRole === 'bot' && message.botSolution,
  );
  return new Set(
    sources
      .filter((source) =>
        botSolutions.some(({ text }) => text.includes(source.text)),
      )
      .map(({ sourceId }) => sourceId),
  );
}
