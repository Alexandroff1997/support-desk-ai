import {
  orderToolResultSchema,
  type OrderToolResult,
} from '@support-desk/contracts';
import {
  AssistantFailure,
  type AssistantTurnInput,
  orderNumberSchema,
  orderStatusArgumentsSchema,
  type OrderStatusContinuation,
  invalidOrderToolArguments,
} from './assistant-model';

type OrderContext = Pick<AssistantTurnInput, 'question' | 'linkedOrderNumber'>;

// Capture malformed numeric tokens too, so they cannot fall back to the linked order.
const orderNumberToken =
  /(?:[+\p{Pd}\u2212][\p{Zs}\t]*)?\p{Nd}+(?:[.,]\p{Nd}+)?(?:[\p{Zs}\t]+\p{Nd}+)*[\p{L}\p{Nd}_]*/u;
const orderNumberPrefix =
  /[№#]|(?<![\p{L}\d])(?:заказ(?:[ауеы]|ом|ов|ами?|ах)?|orders?)(?!\p{L})\s*(?:(?:номер|number)\s*)?[№#]?/u;
const orderNumberSeparator = /[,/–—-]|(?:и|или|либо|and|or)\s+/u;
const orderNumberMention = new RegExp(
  String.raw`(?:${orderNumberPrefix.source})\s*(${orderNumberToken.source}(?:\s*(?:${orderNumberSeparator.source})\s*[№#]?\s*${orderNumberToken.source})*)`,
  'giu',
);

export function expectedOrderNumber({
  question,
  linkedOrderNumber,
}: OrderContext): number | null {
  const tokens = new RegExp(orderNumberToken.source, 'gu');
  const explicit = new Set<number>();
  for (const [, mention] of question.matchAll(orderNumberMention)) {
    for (const [token] of mention.matchAll(tokens)) {
      if (!/^\d+$/u.test(token)) return null;
      explicit.add(Number(token));
    }
  }
  if (explicit.size > 1) return null;

  const [requested] = explicit;
  const parsed = orderNumberSchema.safeParse(requested ?? linkedOrderNumber);
  return parsed.success ? parsed.data : null;
}

export function validateOrderStatusArguments(
  value: unknown,
  context: OrderContext,
) {
  const parsed = orderStatusArgumentsSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.orderNumber !== expectedOrderNumber(context)
  ) {
    throw new AssistantFailure(invalidOrderToolArguments, false);
  }
  return parsed.data;
}

export function validateOrderStatusContinuation(
  input: AssistantTurnInput,
  { turn, toolCallId, result }: OrderStatusContinuation,
): OrderToolResult {
  if (toolCallId !== turn.call.id) {
    throw new AssistantFailure('Mismatched order tool call ID', false);
  }
  const { orderNumber } = validateOrderStatusArguments(
    turn.call.arguments,
    input,
  );
  const parsed = orderToolResultSchema.safeParse(result);
  if (
    !parsed.success ||
    ('orderNumber' in parsed.data && parsed.data.orderNumber !== orderNumber)
  ) {
    throw new AssistantFailure('Invalid order tool result', true);
  }
  return parsed.data;
}

const russianOrderStatusClaim = new RegExp(
  String.raw`(?:^|[?!.:,])\s*(?:(?:мо[йя]|наш[а]?|ваш[а]?)\s+)?(?:заказ|посылк)\p{L}*(?:\s*[№#]?\s*${orderNumberToken.source})?[\s:–—-]+` +
    String.raw`(?:(?:уже|ещ[её])\s+)?(?:не\s+)?(?:отправлен[аоы]?|доставлен[аоы]?|отмен[её]н[аоы]?|обрабатывается|в пути)(?!\p{L})`,
  'iu',
);
const englishOrderStatusClaim =
  /(?:^|[.!?:])\s*(?:(?:your|the)\s+)?(?:order|parcel|package|shipment)(?:\s*[#№]?\s*\d+)?\s+(?:(?:is|was|has|has been)\s+)?(?:(?:already|still|not)\s+)?(?:shipped|dispatched|sent|delivered|arrived|cancell?ed|processing|being processed|in transit|out for delivery)\b/iu;
const orderStatusQuestions = [
  /(?:какой|подскажите|проверьте|уточните)\s+(?:текущий\s+)?статус|^\s*статус\s+(?:моего\s+)?(?:заказ|посылк)/iu,
  /где\s+(?:сейчас\s+)?(?:мо[йяи]\s+)?(?:заказ|посылк|[№#])/iu,
  /когда\s+(?:мне\s+)?(?:привезут|доставят|отправят)/iu,
  /отслед(?:ите|ить)\s+(?:мой\s+)?(?:заказ|посылк)/iu,
  russianOrderStatusClaim,
  /\b(?:where (?:is|are)|where's) (?:my |the )?(?:orders?|parcels?|packages?|shipments?)\b|\b(?:order status|status of (?:my |the )?order)\b/iu,
  /\b(?:has|was|is|when will)\b[^?.!]*\b(?:order|parcel|package|shipment)\b[^?.!]*\b(?:shipped|sent|delivered|dispatched|arrive|ship)\b/iu,
];

export function isOrderStatusQuestion(question: string): boolean {
  return orderStatusQuestions.some((pattern) => pattern.test(question));
}

export function reportsOrderStatus(text: string): boolean {
  return (
    russianOrderStatusClaim.test(text) || englishOrderStatusClaim.test(text)
  );
}
