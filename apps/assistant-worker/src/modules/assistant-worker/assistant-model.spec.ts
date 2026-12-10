import { FixtureAssistantModel, validateDraft } from './assistant-model';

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
    const model = new FixtureAssistantModel();
    await expect(model.draft({
      question: 'Как оформить возврат заказа №1042?',
      ticket: { subject: 'Возврат', description: '' },
      history: [],
      sources: [
        { sourceId: 'orders-status', title: 'Статус заказа', text: 'Проверьте статус заказа.' },
        { sourceId: 'returns-refund', title: 'Возврат средств', text: 'Средства поступят после приёмки.' },
        { sourceId: 'returns-window', title: 'Возврат товара', text: 'Возврат возможен в течение 14 дней.' },
      ],
      order: null,
    })).resolves.toEqual({
      text: 'Возврат возможен в течение 14 дней.',
      citationIds: ['returns-window'],
    });
  });
});
