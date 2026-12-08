import { InternalService } from './internal.service';

describe('InternalService', () => {
  it('returns at most the latest 30 messages through the source message sequence', async () => {
    const ticketId = '00000000-0000-4000-8000-000000000001';
    const authorId = '00000000-0000-4000-8000-000000000002';
    const rows = Array.from({ length: 30 }, (_, index) => {
      const seq = index + 11;
      const suffix = String(seq).padStart(12, '0');
      return {
        id: `00000000-0000-4000-8000-${suffix}`,
        ticketId,
        authorId,
        authorRole: 'customer',
        clientMessageId: `10000000-0000-4000-8000-${suffix}`,
        seq,
        text: `Message ${seq}`,
        createdAt: new Date('2026-12-08T00:00:00.000Z'),
      };
    });
    const query = jest
      .fn()
      .mockResolvedValueOnce([
        {
          id: ticketId,
          subject: 'Need help',
          description: 'Order issue',
          orderNumber: 1042,
          triggerSeq: 40,
        },
      ])
      .mockResolvedValueOnce([...rows].reverse());
    const manager = { query };
    const db = {
      transaction: (
        _isolation: string,
        callback: (transactionManager: typeof manager) => unknown,
      ) => callback(manager),
    };
    const service = new InternalService({
      getDataSource: async () => db as never,
    } as never);

    const result = await service.getTicketContext(
      ticketId,
      '00000000-0000-4000-8000-000000000040',
    );

    expect(result).toEqual({
      ticketId,
      subject: 'Need help',
      description: 'Order issue',
      orderNumber: 1042,
      triggerSeq: 40,
      messages: rows.map((message) => ({
        ...message,
        createdAt: '2026-12-08T00:00:00.000Z',
      })),
    });
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('seq <= $2'),
      [ticketId, 40],
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('LIMIT 30'),
      [ticketId, 40],
    );
    expect(result).not.toHaveProperty('customerId');
  });

  it('returns order status only when the ticket customer owns the order and source message belongs to the ticket', async () => {
    const query = jest.fn().mockResolvedValueOnce([{ status: 'shipped' }]);
    const service = new InternalService({
      getDataSource: async () => ({ query }) as never,
    } as never);

    await expect(
      service.getOrderStatus('ticket-1', 'source-1', 1042),
    ).resolves.toEqual({ orderNumber: 1042, status: 'shipped' });
    expect(query.mock.calls[0][0]).toContain(
      'm.ticket_id = t.id AND m.id = $2',
    );
    expect(query.mock.calls[0][0]).toContain('o.customer_id = t.customer_id');
  });

  it('returns the not-found tool result for an order owned by another customer', async () => {
    const query = jest.fn().mockResolvedValueOnce([]);
    const service = new InternalService({
      getDataSource: async () => ({ query }) as never,
    } as never);

    await expect(
      service.getOrderStatus('ticket-1', 'source-1', 1042),
    ).resolves.toEqual({ code: 'ORDER_NOT_FOUND' });
  });
});
