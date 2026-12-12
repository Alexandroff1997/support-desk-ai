import { DraftAttemptBudget } from './draft-attempt';

describe('DraftAttemptBudget', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shares 24 seconds across calls and aborts an operation that outlives the remainder', async () => {
    const attempt = new DraftAttemptBudget(30_000);
    try {
      const context = attempt.run(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve('context'), 19_000),
          ),
      );
      await jest.advanceTimersByTimeAsync(19_000);
      await expect(context).resolves.toBe('context');

      let signal: AbortSignal | undefined;
      const provider = attempt.run((activeSignal) => {
        signal = activeSignal;
        return new Promise(() => undefined);
      });
      const expired = expect(provider).rejects.toThrow(
        'Draft attempt timed out',
      );
      await jest.advanceTimersByTimeAsync(4_999);
      expect(signal?.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await expired;
      expect(signal?.aborted).toBe(true);
      expect(attempt.durationMs).toBe(24_000);

      const next = jest.fn();
      await expect(attempt.run(next)).rejects.toThrow(
        'Draft attempt timed out',
      );
      expect(next).not.toHaveBeenCalled();
    } finally {
      attempt.dispose();
    }
  });

  it('reserves six seconds for completion when the lease has less than 30 seconds left', async () => {
    const attempt = new DraftAttemptBudget(8_000);
    try {
      const delayed = attempt.run(() => new Promise(() => undefined));
      const expired = expect(delayed).rejects.toThrow(
        'Draft attempt timed out',
      );
      await jest.advanceTimersByTimeAsync(2_000);
      await expired;
      expect(attempt.durationMs).toBe(2_000);
    } finally {
      attempt.dispose();
    }
  });

  it('supports a short bot lease with a configurable completion reserve', async () => {
    const attempt = new DraftAttemptBudget(2_000, {
      maxExternalMs: 2_000,
      reserveMs: 200,
    });
    try {
      const delayed = attempt.run(() => new Promise(() => undefined));
      const expired = expect(delayed).rejects.toThrow(
        'Draft attempt timed out',
      );
      await jest.advanceTimersByTimeAsync(1_800);
      await expired;
      expect(attempt.durationMs).toBe(1_800);
    } finally {
      attempt.dispose();
    }
  });
});
