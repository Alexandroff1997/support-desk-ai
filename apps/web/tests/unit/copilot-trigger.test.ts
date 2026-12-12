import { describe, expect, it } from 'vitest';
import { findCopilotTrigger } from '../../src/widgets/ticket-workspace/copilot-trigger';

describe('findCopilotTrigger', () => {
  it('keeps the customer trigger across bot and system messages after handoff', () => {
    const customer = { authorRole: 'customer' as const };
    const trigger = findCopilotTrigger([customer, { authorRole: 'bot' }, { authorRole: 'system' }]);

    expect(trigger).toBe(customer);
  });

  it('hides the trigger after an agent has replied', () => {
    const trigger = findCopilotTrigger([
      { authorRole: 'customer' as const },
      { authorRole: 'agent' as const },
      { authorRole: 'system' as const },
    ]);

    expect(trigger).toBeUndefined();
  });
});
