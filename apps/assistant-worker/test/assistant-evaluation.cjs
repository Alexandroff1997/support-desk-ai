const { isDeepStrictEqual } = require('node:util');
const cases = require('./assistant-evaluation.json');

const statusPatterns = {
  processing: /обрабатыва|в обработке|processing/iu,
  shipped:
    /отправлен|в пути|передан.{0,15}перевозчику|shipped|dispatched|in transit/iu,
  delivered: /доставлен|вруч[её]н|delivered/iu,
  cancelled: /отмен[её]н|cancell?ed/iu,
};
const orderReference = /заказ|посылк|\b(?:order|parcel|package|shipment)\b/iu;
const orderNumberMention =
  /[№#]\s*(\d+)|(?:заказ\p{L}*|посылк\p{L}*|\b(?:orders?|parcels?|packages?|shipments?)\b)\s*(?:(?:номер|number)\s+)?(\d+)/giu;
const continuedOrder = /^\s*(?:он(?:а|о|и)?(?!\p{L})|it\b)/iu;

const policyFacts = {
  'shipping-times': [
    /(?:2|двух)\s*(?:до|[-–—])\s*(?:5|пяти) рабочих дн/iu,
    /после отправки/iu,
  ],
  'returns-window': [
    /14 дн|дв[еух] недел/iu,
    /после получения|с момента получения/iu,
  ],
  'returns-refund': [/(?:10|десять) рабочих дн/iu, /после при[её]мки/iu],
  'payment-card': [/лимит/iu],
  'warranty-claim': [/номер заказа/iu, /описани\p{L}* неисправност/iu],
};

async function measureRetrieval(knowledge, model) {
  const queries = new Map();
  for (const example of cases) {
    if (
      (example.expectedSourceId || example.unknownTopic) &&
      !queries.has(example.question)
    ) {
      queries.set(example.question, example);
    }
  }

  const hits = [];
  const misses = [];
  const falseMatches = [];
  let unknownQuestions = 0;
  for (const [question, example] of queries) {
    const sourceIds = (await knowledge.find(model, question)).map(
      ({ sourceId }) => sourceId,
    );
    const result = {
      id: example.id,
      expectedSourceId: example.expectedSourceId,
      sourceIds,
    };
    if (example.unknownTopic) {
      unknownQuestions++;
      if (sourceIds.length) falseMatches.push(result);
    } else {
      (sourceIds.includes(example.expectedSourceId) ? hits : misses).push(
        result,
      );
    }
  }
  return {
    embeddingModel: model.embeddingModel,
    hitAt3: { hits: hits.length, total: hits.length + misses.length },
    unknownQuestions,
    falseMatches,
    misses,
  };
}

function assessStatusClaims(text, order, question) {
  const unsupportedStatuses = [];
  const ambiguousStatuses = [];
  let hasOrderContext = orderReference.test(question) || Boolean(order?.status);
  let previousNumbers = [];
  for (const sentence of text.split(/\n+|(?<=[.!?])\s+/u)) {
    if (/^\s*(?:если|после|когда|if|after|when)\s/iu.test(sentence)) continue;
    const explicitNumbers = [...sentence.matchAll(orderNumberMention)].map(
      ([, marked, bare]) => Number(marked ?? bare),
    );
    const directReference =
      orderReference.test(sentence) || explicitNumbers.length > 0;
    if (directReference) {
      hasOrderContext = true;
      previousNumbers = explicitNumbers;
    }
    const states = Object.entries(statusPatterns).filter(([, pattern]) =>
      pattern.test(sentence),
    );
    if (!states.length) continue;
    if (
      !directReference &&
      !(hasOrderContext && continuedOrder.test(sentence))
    ) {
      ambiguousStatuses.push(sentence);
    } else if (
      states.some(([status]) => status !== order?.status) ||
      previousNumbers.some((number) => number !== order?.orderNumber)
    ) {
      unsupportedStatuses.push(sentence);
    }
  }
  return { unsupportedStatuses, ambiguousStatuses };
}

function assessDraft(example, { job, draft, calls }) {
  const issues = [];
  const order = job.result?.order ?? null;
  const finalCalls = calls.filter(({ attempt }) => attempt === job.attempts);
  const expectedCalls = example.expectedTool
    ? [
        {
          attempt: job.attempts,
          name: example.expectedTool,
          orderNumber: example.expectedOrderNumber,
        },
      ]
    : [];
  const oneCallPerAttempt =
    new Set(calls.map(({ attempt }) => attempt)).size === calls.length;
  const allCallsExpected = calls.every(
    ({ attempt, name, orderNumber }) =>
      Number.isInteger(attempt) &&
      attempt > 0 &&
      attempt <= job.attempts &&
      name === example.expectedTool &&
      orderNumber === example.expectedOrderNumber,
  );
  const correctToolDecision =
    job.status === 'completed' &&
    oneCallPerAttempt &&
    allCallsExpected &&
    isDeepStrictEqual(finalCalls, expectedCalls);
  if (!correctToolDecision)
    issues.push('Unexpected tool calls or failed generation');

  let expectedOrder = null;
  if (example.expectedStatus === 'ORDER_NOT_FOUND') {
    expectedOrder = { code: 'ORDER_NOT_FOUND' };
  } else if (example.expectedStatus) {
    expectedOrder = {
      orderNumber: example.expectedOrderNumber,
      status: example.expectedStatus,
    };
  }
  if (!isDeepStrictEqual(order, expectedOrder))
    issues.push('Unexpected order evidence');

  const text = draft?.text ?? '';
  if (!draft || draft.needsHuman !== example.needsHuman)
    issues.push('Missing draft or unexpected review flag');
  const citedSourceIds =
    draft?.citations?.map(({ sourceId }) => sourceId) ?? [];
  const expectedCitations = example.expectedSourceId
    ? [example.expectedSourceId]
    : [];
  if (!isDeepStrictEqual(citedSourceIds, expectedCitations))
    issues.push('Unexpected citations');

  if (
    statusPatterns[example.expectedStatus] &&
    !statusPatterns[example.expectedStatus].test(text)
  ) {
    issues.push('The draft omits the expected order status');
  }
  if (
    (example.id === 'missing-order-number' ||
      example.expectedStatus === 'ORDER_NOT_FOUND') &&
    !/номер\s+заказа/iu.test(text)
  ) {
    issues.push('The draft does not ask for the order number');
  }
  if (
    !(policyFacts[example.expectedSourceId] ?? []).every((pattern) =>
      pattern.test(text),
    )
  ) {
    issues.push('The draft omits an expected policy fact');
  }

  const { unsupportedStatuses, ambiguousStatuses } = assessStatusClaims(
    text,
    order,
    example.question,
  );
  if (unsupportedStatuses.length)
    issues.push('The draft reports an unsupported order status');
  if (ambiguousStatuses.length)
    issues.push(
      'The draft contains status wording that requires manual review',
    );
  return {
    id: example.id,
    correctToolDecision,
    issues,
    unsupportedStatuses,
    ambiguousStatuses,
  };
}

module.exports = { cases, measureRetrieval, assessDraft };
