import { expect, it } from 'vitest';
import { ticketListQueryOptions } from '../../src/entities/ticket/model/use-ticket-list';

it('refreshes the operator queue every ten seconds and leaves other lists event driven', () => {
  expect(ticketListQueryOptions('queue').refetchInterval).toBe(10_000);
  expect(ticketListQueryOptions('mine').refetchInterval).toBe(false);
});
