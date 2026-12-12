import type {
  BotDecision,
  BotHandoffReason,
  BotState,
} from '@support-desk/contracts';

export function isBotActive(state: BotState | null): boolean {
  return (
    state === 'answering' ||
    state === 'waiting_customer' ||
    state === 'awaiting_confirmation'
  );
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const humanRequests = [
  /(?:^|\s)(?:позови(?:те)?|вызови(?:те)?|пригласи(?:те)?|подключи(?:те)?|соедини(?:те)?|переключи(?:те)?|передай(?:те)?)\s+(?:(?:мне|меня|заявку|обращение|к|с|со|на|пожалуйста)\s+)*(?:живого\s+)?(?:оператор\p{L}*|человек\p{L}*|специалист\p{L}*|сотрудник\p{L}*)(?:\s|$)/u,
  /(?<!не )(?:хочу|можно|нужно|могу)\s+(?:поговорить|пообщаться|связаться|связь|общаться)\s+со?\s+(?:живым\s+)?(?:оператором|человеком|специалистом|сотрудником)/u,
  /не хочу (?:говорить|общаться|разговаривать) с (?:ботом|роботом)|(?<!не )(?:нужен|дайте|хочу) (?:живого?\s+|живой\s+)?(?:оператор[а]?|человек[а]?|специалист[а]?)(?:\s|$)/u,
  /\b(?:please )?(?:talk|speak|connect me) (?:to|with) (?:a |an )?(?:human|agent)\b/u,
];
const negativeFeedback = [
  /(?:^|\s)(?:не помог(?:ло|ла)?|не сработал[оа]?|не работает|не реш[еи]л[ао]?|не решен[ао]?|проблема (?:осталась|сохраняется)|все еще не)(?:\s|$)/u,
  /^(?:нет|no)(?:$|\s(?:спасибо|к сожалению|проблема|ошибка|it\b))/u,
];
const positiveFeedback = [
  /^(?:да|yes)(?: спасибо| thanks)?$/u,
  /^(?:да )?(?:спасибо )?(?:вопрос|проблема) (?:решен[ао]?|решил(?:ся|ась|ось))(?: спасибо)?$/u,
  /^(?:да )?(?:спасибо )?(?:помогло|(?:все |теперь )?работает|(?:все )?получилось|решилось|удалось решить)(?: спасибо)?$/u,
  /^(?:yes )?(?:it worked|that helped|problem solved)(?: thanks)?$/u,
];

export function classifyBotMessage(
  text: string,
  awaitingConfirmation: boolean,
): 'handoff' | 'confirm' | 'continue' | null {
  const normalized = normalize(text);
  const directRequest =
    /^(?:оператор[а]?|человека|живой оператор|operator|human|agent)(?: пожалуйста)?$/u;
  const conditional = /(?:^|\s)(?:если|когда|if)\s/u;
  const negatedRequest =
    /(?:^|\s)не (?:надо|нужно|зови|вызывай|подключай|соединяй)/u;
  if (
    directRequest.test(normalized) ||
    (!conditional.test(normalized) &&
      !negatedRequest.test(normalized) &&
      humanRequests.some((pattern) => pattern.test(normalized)))
  )
    return 'handoff';
  if (!awaitingConfirmation) return null;
  if (negativeFeedback.some((pattern) => pattern.test(normalized)))
    return 'continue';
  if (positiveFeedback.some((pattern) => pattern.test(normalized)))
    return 'confirm';
  return null;
}

type Counters = {
  clarifications: number;
  failedSolutions: number;
  replies: number;
};
type Limits = {
  maxClarifications: number;
  maxFailedSolutions: number;
  maxReplies: number;
};

export function rejectBotDecision(
  decision: BotDecision,
  counters: Counters,
  limits: Limits,
): BotHandoffReason | null {
  if (decision.action === 'handoff') return decision.reason;
  if (counters.failedSolutions >= limits.maxFailedSolutions)
    return 'solution_limit';
  if (counters.replies >= limits.maxReplies) return 'reply_limit';
  if (decision.action === 'continue') return 'insufficient_evidence';
  if (
    decision.action === 'clarify' &&
    counters.clarifications >= limits.maxClarifications
  ) {
    return 'clarification_limit';
  }
  return null;
}

export const botIntroduction =
  'Здравствуйте! Я виртуальный помощник службы поддержки.';
export const botConfirmationQuestion = 'Подскажите, удалось решить ваш вопрос?';
export const botClosingMessage =
  'Рад, что вопрос решился. Закрываю обращение. Спасибо, что написали!';
export const botHandoffMessage =
  'Передаю ваше обращение специалисту. Он подключится к диалогу, как только освободится. Вся переписка сохранится, повторно описывать вопрос не потребуется.';
