import { expect, it } from 'vitest';
import { safeReturnTo, sessionLoginDestination } from '../../src/entities/session/model/safe-return-to';

it('keeps a local ticket path after sign-in and rejects external redirects', () => {
  expect(safeReturnTo('/tickets/11111111-1111-4111-8111-111111111111?probe=1')).toBe('/tickets/11111111-1111-4111-8111-111111111111?probe=1');
  expect(safeReturnTo('/help')).toBe('/help');
  expect(safeReturnTo('//attacker.example')).toBeNull();
  expect(safeReturnTo('https://attacker.example')).toBeNull();
  expect(safeReturnTo('/login')).toBeNull();
  expect(safeReturnTo('/api/me')).toBeNull();
  expect(safeReturnTo('/tickets/11111111-1111-4111-8111-111111111111/..')).toBeNull();
  expect(safeReturnTo('/desk/unknown')).toBeNull();
  expect(sessionLoginDestination('/tickets/11111111-1111-4111-8111-111111111111', 'customer')).toBe('/tickets/11111111-1111-4111-8111-111111111111');
  expect(sessionLoginDestination(undefined, 'agent')).toBe('/desk');
  expect(sessionLoginDestination(undefined, 'customer')).toBe('/help');
});
