import { ConflictException } from '@nestjs/common';
import type { CreateTicketRequest, User } from '@support-desk/contracts';
import { TicketsService } from './tickets.service';

const customer: User = {
  id: '4f8a3499-89ce-4777-a346-2dc1be07761f',
  email: 'client@example.com',
  role: 'customer',
  displayName: 'Клиент',
};

const insertedRow = {
  id: 'ecb0642f-3d88-4a18-a045-f9029aab5e4a',
  customer_id: customer.id,
  assignee_id: null,
  category_id: null,
  order_number: null,
  subject: 'Не пришёл заказ',
  description: 'Посылка не доставлена',
  status: 'open' as const,
  created_at: new Date('2026-12-10T00:00:00.000Z'),
  updated_at: new Date('2026-12-10T00:00:00.000Z'),
};

function serviceReturning(rows: unknown[]) {
  const query = jest.fn().mockResolvedValue(rows);
  const service = new TicketsService(
    { getDataSource: async () => ({ query }) } as never,
    {} as never,
    { get: () => false } as never,
  );
  return { service, query };
}

it('atomically replays a create request with the same client request UUID', async () => {
  const { service, query } = serviceReturning([insertedRow]);
  const request: CreateTicketRequest = {
    subject: insertedRow.subject,
    description: insertedRow.description,
    clientRequestId: 'ca55777d-7f38-4ad9-b5f2-660bec4db443',
  };

  const ticket = await service.create(customer, request);

  expect(ticket.id).toBe(insertedRow.id);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][0]).toContain('ON CONFLICT');
  expect(query.mock.calls[0][0]).toContain('IS NOT DISTINCT FROM EXCLUDED.subject');
  expect(query.mock.calls[0][1]).toEqual([
    customer.id,
    null,
    null,
    request.subject,
    request.description,
    request.clientRequestId,
  ]);
});

it('returns a conflict when a client request UUID is reused with different fields', async () => {
  const { service } = serviceReturning([]);
  const request: CreateTicketRequest = {
    subject: 'Changed subject',
    description: 'Changed description',
    clientRequestId: 'ca55777d-7f38-4ad9-b5f2-660bec4db443',
  };

  await expect(service.create(customer, request)).rejects.toBeInstanceOf(ConflictException);
});
