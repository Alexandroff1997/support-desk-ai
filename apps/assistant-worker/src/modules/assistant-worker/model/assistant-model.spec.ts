import { FixtureAssistantModel } from './fixture-assistant-model';
import { reportsOrderStatus, validateOrderStatusArguments } from './order-status';
import { validateDraft } from './draft-policy';
import { type AssistantTurnInput } from './assistant-model';

describe('assistant drafting', () => {
  const model = new FixtureAssistantModel();

  it.each([
    ['Когда привезут посылку?', 'shipping'],
    ['Как оформить возврат товара?', 'returns'],
    ['The card payment was declined', 'payment'],
  ])('embeds %s near its policy', async (question, topic) => {
    const vector = await model.embed(question);
    const policy = model.policyEmbedding(topic);
    expect(vector).toHaveLength(256);
    expect(
      vector.reduce((dot, value, index) => dot + value * policy[index], 0),
    ).toBeGreaterThan(0.7);
  });

  it('keeps unrelated questions away from the fixture policies', async () => {
    expect(await model.embed('Сколько спутников у Юпитера?')).toEqual(
      model.policyEmbedding('unrelated'),
    );
  });

  it.each([
    ['Ваш заказ №1042 отправлен.', true],
    ['Your order #1042 is still processing.', true],
    ['Если заказ доставлен, его можно вернуть в течение 14 дней.', false],
    ['Delivery takes two days after the order is shipped.', false],
  ])('distinguishes a concrete status from a policy in %s', (text, claim) => {
    expect(reportsOrderStatus(text)).toBe(claim);
  });

  it('rejects invented and repeated citations', () => {
    const draft = {
      text: 'Please contact support.',
      citationIds: ['delivery'],
    };
    const sources = [
      { sourceId: 'delivery', title: 'Delivery', text: 'A rule' },
    ];
    expect(validateDraft(draft, sources).citations).toEqual([
      { sourceId: 'delivery', title: 'Delivery', excerpt: 'A rule' },
    ]);
    expect(
      validateDraft({ ...draft, citationIds: [] }, sources).citations,
    ).toEqual([]);
    expect(() =>
      validateDraft({ ...draft, citationIds: ['invented'] }, sources),
    ).toThrow('Invalid draft citations');
    expect(() =>
      validateDraft(
        { ...draft, citationIds: ['delivery', 'delivery'] },
        sources,
      ),
    ).toThrow('Invalid draft citations');
  });

  it('uses the return policy when a return question mentions an order', async () => {
    await expect(
      model.startTurn({
        question: 'Как оформить возврат заказа №1042?',
        ticket: { subject: 'Возврат', description: '' },
        history: [],
        sources: [
          {
            sourceId: 'orders-status',
            title: 'Статус заказа',
            text: 'Проверьте статус заказа.',
          },
          {
            sourceId: 'returns-refund',
            title: 'Возврат средств',
            text: 'Средства поступят после приёмки.',
          },
          {
            sourceId: 'returns-window',
            title: 'Возврат товара',
            text: 'Возврат возможен в течение 14 дней.',
          },
        ],
        linkedOrderNumber: 1042,
      }),
    ).resolves.toEqual({
      kind: 'draft',
      model: 'fixture-policy-v1',
      draft: {
        text: 'Возврат возможен в течение 14 дней.',
        citationIds: ['returns-window'],
        needsHuman: false,
      },
    });
  });
});

describe('fixture model turns', () => {
  const model = new FixtureAssistantModel();
  const shippingTimes = {
    sourceId: 'shipping-times',
    title: 'Сроки доставки',
    text: 'Доставка занимает от 2 до 5 рабочих дней после отправки.',
  };
  const shippingTracking = {
    sourceId: 'shipping-tracking',
    title: 'Отслеживание доставки',
    text: 'Трек-номер появляется после отправки.',
  };
  const returnWindow = {
    sourceId: 'returns-window',
    title: 'Возврат товара',
    text: 'Возврат возможен в течение 14 дней.',
  };
  const refund = {
    sourceId: 'returns-refund',
    title: 'Возврат средств',
    text: 'Средства поступят после приёмки.',
  };
  const context = (
    question: string,
    linkedOrderNumber: number | null = 1042,
    sources: AssistantTurnInput['sources'] = [],
  ): AssistantTurnInput => ({
    question,
    linkedOrderNumber,
    ticket: { subject: 'Заказ №9999', description: 'Поправка к заказу №9998' },
    history: [
      { authorRole: 'customer', text: 'Ранее спрашивал о заказе №9997.' },
    ],
    sources,
  });

  it.each([
    ['Сколько обычно занимает доставка?', shippingTimes],
    [
      'Сколько занимает доставка заказа после того, как он отправлен?',
      shippingTimes,
    ],
    ['How long does standard shipping take?', shippingTimes],
    ['Как оформить возврат заказа №1042?', returnWindow],
    ['Можно ли вернуть заказ, который уже доставлен?', returnWindow],
    ['Когда вернут деньги за заказ №1042?', refund],
    ['How do I return order #1042?', returnWindow],
  ])(
    'answers %s from a policy without a tool call',
    async (question, source) => {
      await expect(
        model.startTurn(
          context(question, 1042, [
            shippingTracking,
            shippingTimes,
            refund,
            returnWindow,
          ]),
        ),
      ).resolves.toEqual({
        kind: 'draft',
        model: 'fixture-policy-v1',
        draft: {
          text: source.text,
          citationIds: [source.sourceId],
          needsHuman: false,
        },
      });
    },
  );

  it.each([
    ['Моя посылка уже отправлена?', 1048, 1048],
    ['Где моя посылка?', 1042, 1042],
    ['Где моя посылка? Хочу заказать 2 товара.', 1042, 1042],
    ['Где заказ №1051?', 1042, 1051],
    ['Подскажите статус заказа #1051', 1042, 1051],
    ['Where is order #1051?', null, 1051],
    ['Has my parcel been shipped?', 1048, 1048],
    ['Где заказ №1?', null, 1],
    ['Где заказ №2147483647?', null, 2147483647],
    ['Где заказ №1051? Повторю: №1051.', 1042, 1051],
  ])(
    'requests the expected order for %s',
    async (question, linked, expected) => {
      const turn = await model.startTurn(context(question, linked));
      expect(turn).toMatchObject({
        kind: 'toolCall',
        call: { name: 'getOrderStatus', arguments: { orderNumber: expected } },
      });
      if (turn.kind !== 'toolCall') throw new Error('Expected a tool call');
      expect(turn.call.id).toEqual(expect.any(String));
      expect(turn.call.id).not.toBe('');
      expect(turn.assistantMessage).toEqual({
        role: 'assistant',
        toolCalls: [turn.call],
      });
    },
  );

  it.each([
    ['Где моя посылка?', null],
    ['Где мои заказы №1042 и №1048?', 1042],
    ['Где заказы 1042 и 1048?', 1042],
    ['Где заказ №0?', 1042],
    ['Где заказ №-1042?', 1042],
    ['Где заказ №−1051?', 1042],
    ['Где заказ №1 051?', 1042],
    ['Где заказ №1 051?', 1042],
    ['Где заказ №1042.5?', 1042],
    ['Где заказ №1042abc?', 1042],
    ['Где заказ №2147483648?', 1042],
    ['Где заказ №999999999999?', 1042],
  ])(
    'asks for the order number on %s when there is no unique valid number',
    async (question, linked) => {
      await expect(model.startTurn(context(question, linked))).resolves.toEqual(
        {
          kind: 'draft',
          model: 'fixture-policy-v1',
          draft: {
            text: expect.stringContaining('номер заказа'),
            citationIds: [],
            needsHuman: true,
          },
        },
      );
    },
  );

  it.each([
    [1042, 'shipped', 'отправлен'],
    [1048, 'processing', 'обрабатывается'],
    [1051, 'delivered', 'доставлен'],
    [1048, 'cancelled', 'отменён'],
  ] as const)(
    'uses the tool result for order %i with status %s',
    async (orderNumber, status, text) => {
      const input = context(
        'Моя посылка уже отправлена? Сколько обычно занимает доставка?',
        orderNumber,
        [shippingTracking, shippingTimes],
      );
      const turn = await model.startTurn(input);
      if (turn.kind !== 'toolCall') throw new Error('Expected a tool call');
      await expect(
        model.finishTurn(input, {
          turn,
          toolCallId: turn.call.id,
          result: { orderNumber, status },
        }),
      ).resolves.toEqual({
        model: 'fixture-policy-v1',
        draft: {
          text: `Заказ №${orderNumber} ${text}.\n\n${shippingTimes.text}`,
          citationIds: ['shipping-times'],
          needsHuman: false,
        },
      });
    },
  );

  it('answers a status-only question without citing a policy candidate', async () => {
    const input = context('Где моя посылка?', 1042, [shippingTimes]);
    const turn = await model.startTurn(input);
    if (turn.kind !== 'toolCall') throw new Error('Expected a tool call');
    await expect(
      model.finishTurn(input, {
        turn,
        toolCallId: turn.call.id,
        result: { orderNumber: 1042, status: 'shipped' },
      }),
    ).resolves.toEqual({
      model: 'fixture-policy-v1',
      draft: {
        text: 'Заказ №1042 отправлен.',
        citationIds: [],
        needsHuman: false,
      },
    });
  });

  it('keeps the shipping policy when the order cannot be found', async () => {
    const input = context(
      'Где заказ №1051? Сколько времени занимает доставка?',
      1042,
      [shippingTimes],
    );
    const turn = await model.startTurn(input);
    if (turn.kind !== 'toolCall') throw new Error('Expected a tool call');
    const { draft } = await model.finishTurn(input, {
      turn,
      toolCallId: turn.call.id,
      result: { code: 'ORDER_NOT_FOUND' },
    });
    expect(draft.text).toContain('номер заказа');
    expect(draft.text).toContain(shippingTimes.text);
    expect(draft.citationIds).toEqual(['shipping-times']);
    expect(draft.needsHuman).toBe(true);
  });

  it('checks that the result belongs to the same call and order', async () => {
    const input = context('Где моя посылка?');
    const turn = await model.startTurn(input);
    if (turn.kind !== 'toolCall') throw new Error('Expected a tool call');
    await expect(
      model.finishTurn(input, {
        turn,
        toolCallId: 'different-call',
        result: { orderNumber: 1042, status: 'shipped' },
      }),
    ).rejects.toThrow('Mismatched order tool call ID');
    await expect(
      model.finishTurn(input, {
        turn,
        toolCallId: turn.call.id,
        result: { orderNumber: 1048, status: 'processing' },
      }),
    ).rejects.toThrow('Invalid order tool result');
  });

  it('allows tool arguments only for the order selected from the current question or its binding', () => {
    const input = context('Где заказ №1051?', 1042);
    expect(validateOrderStatusArguments({ orderNumber: 1051 }, input)).toEqual({
      orderNumber: 1051,
    });
    for (const orderNumber of [
      1042,
      9997,
      9998,
      9999,
      0,
      -1,
      1.5,
      2147483648,
      '1051',
    ]) {
      expect(() =>
        validateOrderStatusArguments({ orderNumber }, input),
      ).toThrow('Invalid order tool arguments');
    }
    expect(() =>
      validateOrderStatusArguments(
        { orderNumber: 1051, customerId: 'unexpected' },
        input,
      ),
    ).toThrow('Invalid order tool arguments');
    expect(() =>
      validateOrderStatusArguments(
        { orderNumber: 1051 },
        context('Где заказы 1051 и 1042?', 1051),
      ),
    ).toThrow('Invalid order tool arguments');
    expect(() =>
      validateOrderStatusArguments(
        { orderNumber: 1051 },
        context('Где моя посылка?', null),
      ),
    ).toThrow('Invalid order tool arguments');
    expect(
      validateOrderStatusArguments(
        { orderNumber: 1042 },
        context('Где моя посылка?'),
      ),
    ).toEqual({ orderNumber: 1042 });
  });
});
