import { expect, it } from 'vitest';
import { sessionHome } from '../../src/entities/session/model/session-home';

it('routes customers to help and agents to their desk', () => {
  expect(sessionHome('customer')).toBe('/help');
  expect(sessionHome('agent')).toBe('/desk');
});
