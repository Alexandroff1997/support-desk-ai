import { createServer } from 'node:http';
import { ticketSummarySchema } from '@support-desk/contracts';
import { botDemoMessages, botDemoTicket, demoDraft, demoMessages, demoTickets } from './fixtures/ticket-data.ts';

const port = Number(process.env.PORT ?? 3101);
const customer = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'customer1@example.test',
  role: 'customer',
  displayName: 'Клиент',
};
const agent = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'agent1@example.test',
  role: 'agent',
  displayName: 'Оператор',
};
const sessions = new Map();
const [ticket, returnTicket] = demoTickets;
const emptyAssignedTicket = {
  ...returnTicket,
  id: '33333333-3333-4333-8333-333333333335',
  subject: 'Как изменить адрес?',
  assigneeId: agent.id,
  status: 'in_progress',
};
const tickets = [...demoTickets, emptyAssignedTicket];
const summaryProjection = ticketSummarySchema.strip();
const messageStates = new Map();

function json(response, status, data, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(data));
}

function userFor(request) {
  const sid = sessionId(request);
  return sid ? sessions.get(decodeURIComponent(sid)) : undefined;
}

function sessionId(request) {
  return /(?:^|;\s*)sid=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
}

function messagesFor(request, id) {
  const sid = sessionId(request);
  if (!sid) return [];
  const key = `${decodeURIComponent(sid)}:${id}`;
  if (!messageStates.has(key)) messageStates.set(key, id === ticket.id ? [...demoMessages] : id === botDemoTicket.id ? [...botDemoMessages] : []);
  return messageStates.get(key);
}

async function body(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`);
  if (request.method === 'GET' && url.pathname === '/health') {
    response.writeHead(204).end();
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/auth/login') {
    const input = await body(request);
    const account = input.email === agent.email ? agent : input.email === customer.email ? customer : undefined;
    if (!account || input.password !== 'SupportDeskDemo123!') {
      json(response, 401, { code: 'INVALID_CREDENTIALS', message: 'Unauthorized' });
      return;
    }
    const sid = crypto.randomUUID();
    sessions.set(sid, account);
    json(response, 200, { user: account }, { 'set-cookie': `sid=${sid}; Path=/; HttpOnly; SameSite=Lax` });
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/auth/logout') {
    const sid = /(?:^|;\s*)sid=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
    if (sid) sessions.delete(decodeURIComponent(sid));
    response.writeHead(204, { 'set-cookie': 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }).end();
    return;
  }
  const user = userFor(request);
  if (!user) {
    json(response, 401, { code: 'UNAUTHENTICATED', message: 'Unauthorized' });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/me') {
    json(response, 200, { user });
    return;
  }
  if (request.method === 'GET' && ['/api/tickets/mine', '/api/tickets/queue'].includes(url.pathname)) {
    const items = url.pathname.endsWith('/queue')
      ? tickets.filter((item) => item.status === 'open' && item.assigneeId === null &&
        (!item.botState || item.botState === 'waiting_agent'))
      : user.role === 'agent' ? tickets.filter((item) => item.assigneeId === user.id) : tickets;
    const summaries = items.map((item) => summaryProjection.parse(item));
    json(response, 200, { items: summaries, nextCursor: null });
    return;
  }
  const ticketRoute = /^\/api\/tickets\/([\da-f-]{36})(?:\/(messages|draft))?$/i.exec(url.pathname);
  if (ticketRoute) {
    const [, id, action] = ticketRoute;
    const selected = tickets.find((item) => item.id === id);
    if (!selected || (user.role === 'customer' && selected.customerId !== user.id)) {
      json(response, 404, { code: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (action === 'draft' && request.method === 'GET') {
      json(response, 200, { draft: id === ticket.id && user.role === 'agent' ? demoDraft : null });
      return;
    }
    if (action === 'messages' && request.method === 'GET') {
      json(response, 200, { items: messagesFor(request, id), previousSeq: null, nextSeq: null });
      return;
    }
    if (action === 'messages' && request.method === 'POST') {
      if (user.role === 'agent' && selected.assigneeId !== user.id) {
        json(response, 403, { code: 'FORBIDDEN', message: 'Forbidden' });
        return;
      }
      const input = await body(request);
      const history = messagesFor(request, id);
      const message = {
        id: crypto.randomUUID(), ticketId: id, authorId: user.id, authorRole: user.role,
        clientMessageId: input.clientMessageId, seq: (history.at(-1)?.seq ?? 0) + 1,
        text: input.text.trim(), createdAt: new Date().toISOString(),
      };
      history.push(message);
      json(response, 201, message);
      return;
    }
    if (!action && request.method === 'GET') {
      json(response, 200, selected);
      return;
    }
  }
  json(response, 404, { code: 'NOT_FOUND', message: 'Not found' });
});

server.listen(port, '127.0.0.1');
