import { expect, it } from 'vitest';
import { ticketMessagesPath, ticketPath } from '../../src/entities/ticket/api/endpoints';

it('encodes the ticket ID as one path segment', () => {
  expect(ticketPath('a/b')).toBe('/api/tickets/a%2Fb');
});

it('requests the initial 30 messages', () => {
  expect(ticketMessagesPath('abc')).toBe('/api/tickets/abc/messages?limit=30');
});
