import { classifyBotMessage, rejectBotDecision } from './bot-policy';

describe('customer intent', () => {
  it.each([
    'Оператор!',
    'Позови человека',
    'Хочу поговорить со специалистом',
    'Не хочу общаться с ботом',
    'Не помогло. Подключите, пожалуйста, оператора',
    'Позовите мне оператора',
  ])('recognizes an explicit handoff request: %s', (text) => {
    expect(classifyBotMessage(text, false)).toBe('handoff');
  });

  it('accepts explicit confirmation only in the context of a proposed solution', () => {
    expect(classifyBotMessage('Да, спасибо, проблема решена!', true)).toBe(
      'confirm',
    );
    expect(
      classifyBotMessage('Да, спасибо, проблема решена!', false),
    ).toBeNull();
    expect(classifyBotMessage('Спасибо', true)).toBeNull();
    expect(classifyBotMessage('Да, всё получилось', true)).toBe('confirm');
    expect(classifyBotMessage('Да, но проблема осталась', true)).toBe(
      'continue',
    );
    expect(classifyBotMessage('Цитата: «вопрос решён»', true)).toBeNull();
  });

  it('does not interpret mentions and negated requests as handoff', () => {
    expect(
      classifyBotMessage('Мой оператор связи поменял тариф', true),
    ).toBeNull();
    expect(classifyBotMessage('Не зовите оператора', true)).toBeNull();
    expect(classifyBotMessage('Мне не нужен оператор', true)).toBeNull();
    expect(
      classifyBotMessage('Если не поможет, позовите оператора', true),
    ).toBeNull();
  });
});

const limits = { maxClarifications: 2, maxFailedSolutions: 2, maxReplies: 6 };
const counters = { clarifications: 0, failedSolutions: 0, replies: 0 };

it('permits a grounded proposal within the conversation limits', () => {
  expect(
    rejectBotDecision(
      { action: 'solution', text: 'Some steps' },
      counters,
      limits,
    ),
  ).toBeNull();
});

it('stops repeated clarification, exhausted replies and failed solutions', () => {
  expect(
    rejectBotDecision(
      { action: 'clarify', text: 'A question?' },
      { ...counters, clarifications: 2 },
      limits,
    ),
  ).toBe('clarification_limit');
  expect(
    rejectBotDecision(
      { action: 'clarify', text: 'A question?' },
      { ...counters, replies: 6 },
      limits,
    ),
  ).toBe('reply_limit');
  expect(
    rejectBotDecision(
      { action: 'solution', text: 'Some steps' },
      { ...counters, failedSolutions: 2 },
      limits,
    ),
  ).toBe('solution_limit');
});

it('honors an explicit worker handoff and never accepts a worker close action', () => {
  expect(
    rejectBotDecision(
      { action: 'handoff', reason: 'needs_agent' },
      counters,
      limits,
    ),
  ).toBe('needs_agent');
});
