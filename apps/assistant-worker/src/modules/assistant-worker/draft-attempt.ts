const externalBudgetMs = 24_000;
const completionReserveMs = 6_000;

export class DraftAttemptTimeout extends Error {
  constructor() {
    super('Draft attempt timed out');
  }
}

export class DraftAttemptBudget {
  private readonly startedAt = performance.now();
  private readonly controller = new AbortController();
  private readonly deadline: number;
  private readonly timer: ReturnType<typeof setTimeout>;

  constructor(
    leaseRemainingMs: number,
    budgetOptions = {
      reserveMs: completionReserveMs,
      maxExternalMs: externalBudgetMs,
    },
  ) {
    const budget = Math.max(
      0,
      Math.min(
        budgetOptions.maxExternalMs,
        leaseRemainingMs - budgetOptions.reserveMs,
      ),
    );
    this.deadline = this.startedAt + budget;
    this.timer = setTimeout(
      () => this.controller.abort(new DraftAttemptTimeout()),
      budget,
    );
  }

  get durationMs(): number {
    return Math.round(performance.now() - this.startedAt);
  }

  async run<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    this.checkDeadline();
    const { signal } = this.controller;
    let onAbort!: () => void;
    const timeout = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const result = await Promise.race([operation(signal), timeout]);
      this.checkDeadline();
      return result;
    } catch (error) {
      this.checkDeadline();
      throw error;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
  }

  private checkDeadline(): void {
    if (performance.now() >= this.deadline && !this.controller.signal.aborted) {
      this.controller.abort(new DraftAttemptTimeout());
    }
    this.controller.signal.throwIfAborted();
  }
}

export function externalRequestSignal(
  timeoutMs: number,
  signal?: AbortSignal,
): AbortSignal {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
