import { type OrderToolResult } from '@support-desk/contracts';
import {
  AssistantFailure,
  type PolicySource,
  type AssistantTurnInput,
  draftOutputSchema,
  type AssistantTurnDraft,
} from './assistant-model';

export function validateDraft(value: unknown, sources: PolicySource[]) {
  const parsed = draftOutputSchema.safeParse(value);
  if (!parsed.success)
    throw new AssistantFailure('Invalid draft structure', true);

  const { text, citationIds } = parsed.data;
  const byId = new Map(
    sources.map(({ sourceId, title, text }) => [
      sourceId,
      { sourceId, title, excerpt: text.trim().slice(0, 480) || undefined },
    ]),
  );
  const citations = citationIds.map((id) => byId.get(id));
  if (
    new Set(citationIds).size !== citationIds.length ||
    citations.some((citation) => !citation)
  ) {
    throw new AssistantFailure('Invalid draft citations', true);
  }

  return {
    text,
    citations: citations.filter((citation) => citation !== undefined),
  };
}

export const returnQuestion = /возврат|верну(?:ть|т)|refund|return/iu;
const shippingTimeQuestion =
  /сколько[^?.!]*достав|(?:срок\p{L}*|время)\s+достав|\b(?:how long[^?.!]*(?:delivery|shipping|arriv|ship)|(?:delivery|shipping) time)/iu;

const orderStatuses = {
  processing: 'обрабатывается',
  shipped: 'отправлен',
  delivered: 'доставлен',
  cancelled: 'отменён',
};

export function requestedPolicy({ question, sources }: AssistantTurnInput) {
  if (shippingTimeQuestion.test(question)) {
    return {
      source: sources.find(({ sourceId }) => sourceId === 'shipping-times'),
      reviewText: 'Срок доставки оператор проверит отдельно.',
    };
  }
  if (returnQuestion.test(question)) {
    const id = /деньг|средств|возмещ|refund/iu.test(question)
      ? 'returns-refund'
      : 'returns-window';
    return {
      source: sources.find(({ sourceId }) => sourceId === id),
      reviewText: 'Условия возврата оператор проверит отдельно.',
    };
  }
  return undefined;
}

export function orderStatusText(order: OrderToolResult): string {
  return 'status' in order
    ? `Заказ №${order.orderNumber} ${orderStatuses[order.status]}.`
    : 'Не удалось найти этот заказ среди ваших заказов.';
}

export function fixtureDraft(source: PolicySource | undefined, ...text: string[]) {
  return {
    text:
      [...text, source?.text].filter(Boolean).join('\n\n') ||
      'Уточните, пожалуйста, детали обращения. Оператор проверит ваш вопрос.',
    citationIds: source ? [source.sourceId] : [],
  };
}

export function reviewDraft(
  source: PolicySource | undefined,
  text: string,
  order: OrderToolResult | null,
): AssistantTurnDraft {
  return {
    ...fixtureDraft(source, order ? orderStatusText(order) : '', text),
    needsHuman: true,
  };
}
