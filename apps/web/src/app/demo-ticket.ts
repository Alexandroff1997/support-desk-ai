import { messageSchema, ticketSchema } from '@support-desk/contracts';

const customerId = '11111111-1111-4111-8111-111111111111';
const agentId = '22222222-2222-4222-8222-222222222222';

export const demoTicket = ticketSchema.parse({
  id: '33333333-3333-4333-8333-333333333333',
  customerId,
  assigneeId: agentId,
  categoryId: null,
  orderNumber: 1042,
  subject: 'Где мой заказ?',
  description: 'Хочу уточнить статус заказа и ожидаемую дату доставки.',
  status: 'in_progress',
  createdAt: '2026-12-08T10:24:00.000Z',
  updatedAt: '2026-12-08T10:31:00.000Z',
});

export const demoMessages = messageSchema.array().parse([
  {
    id: '44444444-4444-4444-8444-444444444441',
    ticketId: demoTicket.id,
    authorId: customerId,
    authorRole: 'customer',
    clientMessageId: '55555555-5555-4555-8555-555555555551',
    seq: 1,
    text: 'Здравствуйте! Подскажите, пожалуйста, когда доставят заказ №1042?',
    createdAt: '2026-12-08T10:24:00.000Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444442',
    ticketId: demoTicket.id,
    authorId: agentId,
    authorRole: 'agent',
    clientMessageId: '55555555-5555-4555-8555-555555555552',
    seq: 2,
    text: 'Здравствуйте! Заказ уже в пути. Ожидаем доставку 10 декабря. В день доставки вам придёт уведомление.',
    createdAt: '2026-12-08T10:28:00.000Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444443',
    ticketId: demoTicket.id,
    authorId: customerId,
    authorRole: 'customer',
    clientMessageId: '55555555-5555-4555-8555-555555555553',
    seq: 3,
    text: 'Спасибо, буду ждать уведомления!',
    createdAt: '2026-12-08T10:31:00.000Z',
  },
]);
