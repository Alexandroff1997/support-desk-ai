const user = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  email: 'customer@example.com',
  role: 'customer',
  displayName: 'Alex Customer',
};

const ticketSummary = {
  id: '123e4567-e89b-42d3-a456-426614174001',
  customerId: user.id,
  assigneeId: '123e4567-e89b-42d3-a456-426614174002',
  categoryId: null,
  orderNumber: 1042,
  subject: 'Cannot sign in',
  status: 'open',
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T10:01:00.000Z',
};

const message = {
  id: '123e4567-e89b-42d3-a456-426614174003',
  ticketId: ticketSummary.id,
  authorId: user.id,
  authorRole: 'customer',
  clientMessageId: '123e4567-e89b-42d3-a456-426614174006',
  seq: 1,
  text: 'I cannot sign in.',
  createdAt: '2026-12-08T10:02:00.000Z',
};

const draft = {
  id: '123e4567-e89b-42d3-a456-426614174004',
  ticketId: ticketSummary.id,
  sourceMessageId: message.id,
  text: 'Please try resetting your password.',
  createdAt: '2026-12-08T10:03:00.000Z',
};

const apiError = { code: 'NOT_FOUND', message: 'Ticket not found.' };

module.exports = {
  apiError,
  draft,
  message,
  ticketSummary,
  user,
};
