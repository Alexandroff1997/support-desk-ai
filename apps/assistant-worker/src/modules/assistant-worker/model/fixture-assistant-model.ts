import {
  embeddingDimensions,
  type AssistantTurnInput,
  type BotTurnInput,
  type BotTurn,
  type ModelDraft,
  type AssistantTurn,
  type OrderStatusContinuation,
  type AssistantTurnModel,
} from './assistant-model';
import {
  expectedOrderNumber,
  validateOrderStatusContinuation,
  isOrderStatusQuestion,
} from './order-status';
import {
  returnQuestion,
  requestedPolicy,
  orderStatusText,
  fixtureDraft,
  reviewDraft,
} from './draft-policy';

const topics: ReadonlyArray<[string, RegExp]> = [
  [
    'shipping',
    /достав|посыл|привез|отправ|shipping|delivery|parcel|tracking/iu,
  ],
  ['returns', returnQuestion],
  ['payment', /оплат|плат[её]ж|карт[аыуеой]|pay(?:ment)?|charged|card/iu],
  ['warranty', /гарант|сломал|warranty|defect/iu],
  ['order', /заказ|order/iu],
];

export class FixtureAssistantModel implements AssistantTurnModel {
  readonly mode = 'fixture';
  readonly generationModel = 'fixture-policy-v1';
  readonly embeddingModel = 'fixture-policy-v1';

  policyEmbedding(topic: string): number[] {
    const index = topics.findIndex(([name]) => topic === name);
    return Array.from({ length: embeddingDimensions }, (_, position) =>
      Number(position === (index === -1 ? topics.length : index)),
    );
  }

  embed(text: string): Promise<number[]> {
    const scores = topics.map(([, pattern]) => Number(pattern.test(text)));
    const norm = Math.hypot(...scores);
    return Promise.resolve(
      norm === 0
        ? this.policyEmbedding('unrelated')
        : Array.from(
            { length: embeddingDimensions },
            (_, position) => (scores[position] ?? 0) / norm,
          ),
    );
  }

  startTurn(input: AssistantTurnInput): Promise<AssistantTurn> {
    const { question, sources } = input;
    const policy = requestedPolicy(input);
    if (!isOrderStatusQuestion(question)) {
      const source = policy ? policy.source : sources[0];
      return Promise.resolve({
        kind: 'draft',
        model: this.generationModel,
        draft: { ...fixtureDraft(source), needsHuman: !source },
      });
    }

    const orderNumber = expectedOrderNumber(input);
    if (orderNumber === null) {
      return Promise.resolve({
        kind: 'draft',
        model: this.generationModel,
        draft: reviewDraft(
          policy?.source,
          'Уточните, пожалуйста, номер заказа.',
          null,
        ),
      });
    }

    const call = {
      id: `fixture-order-status-${orderNumber}`,
      name: 'getOrderStatus',
      arguments: { orderNumber },
    } as const;
    return Promise.resolve({
      kind: 'toolCall',
      call,
      assistantMessage: { role: 'assistant', toolCalls: [call] },
    });
  }

  async finishTurn(
    input: AssistantTurnInput,
    continuation: OrderStatusContinuation,
  ): Promise<ModelDraft> {
    const result = validateOrderStatusContinuation(input, continuation);
    const policy = requestedPolicy(input);
    const notFound = 'code' in result;
    const missingPolicy = policy !== undefined && policy.source === undefined;
    return {
      model: this.generationModel,
      draft: {
        ...fixtureDraft(
          policy?.source,
          orderStatusText(result),
          notFound ? 'Уточните, пожалуйста, номер заказа.' : '',
          missingPolicy ? policy.reviewText : '',
        ),
        needsHuman: notFound || missingPolicy,
      },
    };
  }

  botTurn(input: BotTurnInput): Promise<BotTurn> {
    const source = requestedPolicy({ ...input, linkedOrderNumber: null })?.source ?? input.sources[0];
    if (!source) {
      return Promise.resolve({
        model: this.generationModel,
        decision: {
          action: 'handoff',
          reason: 'insufficient_evidence',
        },
      });
    }
    return Promise.resolve({
      model: this.generationModel,
      decision: { action: 'solution', text: source.text },
    });
  }
}
