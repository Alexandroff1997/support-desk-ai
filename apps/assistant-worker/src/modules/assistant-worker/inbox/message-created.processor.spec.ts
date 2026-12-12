import { MessageCreatedProcessor } from './message-created.processor';
import { PgService } from '../../../platform/db/pg.service';

describe('MessageCreatedProcessor', () => {
  const topic = 'support.message.created.v1';
  const event = {
    eventId: 'd45cd9cf-fc47-4a6b-a34d-d49a6958b37a',
    ticketId: 'bb3dc11d-462e-4313-afca-8c21ec239c76',
    version: 1,
    occurredAt: '2026-12-08T10:00:00.000Z',
    payload: {
      id: '8a15a36a-a5a8-4b06-bfb1-5148df86b490',
      authorId: '88e96f77-9de7-4a1c-9370-df73a66e2f5e',
      authorRole: 'customer',
      text: 'I need help',
      createdAt: '2026-12-08T10:00:00.000Z',
    },
  };

  function createProcessor(queryResults: unknown[][] = [[]]) {
    const query = jest
      .fn()
      .mockImplementation(() => queryResults.shift() ?? []);
    const dataSource = {
      transaction: jest.fn(
        async (callback: (manager: { query: typeof query }) => unknown) =>
          callback({ query }),
      ),
    };
    const pgService = {
      getDataSource: jest.fn().mockResolvedValue(dataSource),
    };
    return {
      processor: new MessageCreatedProcessor(pgService as unknown as PgService),
      query,
      dataSource,
      pgService,
    };
  }

  it('stores the inbox record and draft job in one transaction for a valid event', async () => {
    const { processor, query, dataSource } = createProcessor([
      [{ event_id: event.eventId }],
      [],
    ]);

    await processor.process(
      topic,
      2,
      '41',
      Buffer.from(event.ticketId),
      Buffer.from(JSON.stringify(event)),
    );

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][1]).toEqual([topic, 2, '41', event.eventId]);
    expect(query.mock.calls[1][1]).toEqual([
      event.payload.id,
      event.eventId,
      event.ticketId,
      JSON.stringify(event.payload),
    ]);
  });

  it('durably records malformed messages as rejected inbox entries', async () => {
    const { processor, query } = createProcessor();

    await processor.process(
      topic,
      0,
      '12',
      Buffer.from(event.ticketId),
      Buffer.from('{'),
    );

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual([
      topic,
      0,
      '12',
      null,
      expect.stringContaining('JSON'),
    ]);
  });

  it('rejects a valid event whose Kafka key does not exactly match ticketId', async () => {
    const { processor, query } = createProcessor();

    await processor.process(
      topic,
      0,
      '12',
      Buffer.from(`${event.ticketId} `),
      Buffer.from(JSON.stringify(event)),
    );

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual([
      topic,
      0,
      '12',
      null,
      expect.stringContaining('key'),
    ]);
  });

  it('does not create another job when the event is already in the inbox', async () => {
    const { processor, query } = createProcessor([[]]);

    await processor.process(
      topic,
      0,
      '12',
      Buffer.from(event.ticketId),
      Buffer.from(JSON.stringify(event)),
    );

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('records operator replies without requesting another draft', async () => {
    const { processor, query } = createProcessor([
      [{ event_id: event.eventId }],
    ]);
    await processor.process(
      topic,
      0,
      '12',
      Buffer.from(event.ticketId),
      Buffer.from(
        JSON.stringify({
          ...event,
          payload: { ...event.payload, authorRole: 'agent' },
        }),
      ),
    );
    expect(query).toHaveBeenCalledTimes(1);
  });
});
