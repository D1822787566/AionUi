import type {
  AccountAction,
  ReportTarget,
  TerminalRegistrationDependencies,
  TerminalReport,
  TerminalState,
} from './types';

const PERIOD = 600_000;
const TIMEOUT = 5000;
type Event = TerminalReport['event'];
type Pending = {
  target: ReportTarget;
  targetRevision: number;
  accountRevision: number;
  body: TerminalReport;
  bytes: string;
};
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function timed<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('REPORT_TIMEOUT')), TIMEOUT);
    promise
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
      .catch((): void => undefined);
  });
}
export class TerminalRegistrationService {
  private state: TerminalState | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private targetRevision = 0;
  private observation = 0;
  private targetKey: string | null = null;
  private pending: Pending | null = null;
  private queued: Event | null = null;
  private working = false;
  private stopped = true;
  private paused = false;
  private writes: Promise<void> = Promise.resolve();
  private seen = new Set<string>();
  private lastWake = -Infinity;
  private ready: Promise<TerminalState> | null = null;
  private lastFailure: string | null = null;

  constructor(private readonly deps: TerminalRegistrationDependencies) {}
  async start(): Promise<void> {
    if (!this.stopped) return;
    this.stopped = false;
    try {
      this.ready = this.deps.load();
      this.state = await this.ready;
    } catch {
      this.pause('TERMINAL_STORAGE_UNAVAILABLE');
      return;
    }
    if (this.stopped) return;
    this.schedule();
    this.trigger('terminal_registered');
  }
  stop(): void {
    this.stopped = true;
    this.observation++;
    this.targetRevision++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.queued = null;
  }
  private schedule(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.wake(), PERIOD);
  }
  private wake(): void {
    if (Date.now() - this.lastWake < 1000) return;
    this.lastWake = Date.now();
    this.trigger('terminal_heartbeat');
  }
  resume(): void {
    if (this.stopped) return;
    this.schedule();
    this.wake();
  }
  sourceChanged(): void {
    this.targetRevision++;
    this.observation++;
    this.pending = null;
    this.targetKey = null;
    this.trigger('terminal_registered');
  }
  async notify(action: AccountAction): Promise<void> {
    if (!this.state && this.ready) {
      try {
        await this.ready;
      } catch {
        return;
      }
    }
    if (!this.state || this.paused || this.stopped) return;
    if (
      !action ||
      !['login', 'logout'].includes(action.kind) ||
      typeof action.operationId !== 'string' ||
      !action.operationId ||
      action.operationId.length > 128 ||
      (action.kind === 'login' &&
        (typeof action.account !== 'string' || !action.account.trim() || [...action.account].length > 256))
    )
      return;
    if (this.seen.has(action.operationId) || this.state.action?.operationId === action.operationId) return;
    if (this.state.accountRevision >= Number.MAX_SAFE_INTEGER) {
      this.pause('TERMINAL_SEQUENCE_EXHAUSTED');
      return;
    }
    this.seen.add(action.operationId);
    this.observation++;
    this.state.accountRevision++;
    this.state.action = {
      kind: action.kind,
      operationId: action.operationId,
      ...(action.kind === 'login' ? { account: action.account?.trim() } : {}),
      revision: this.state.accountRevision,
    };
    this.pending = null;
    await this.persist();
    this.trigger('terminal_account_changed');
  }
  private pause(code: string): void {
    this.paused = true;
    this.queued = null;
    this.failure(code);
  }
  private failure(code: string): void {
    if (this.lastFailure !== code) this.deps.log(code);
    this.lastFailure = code;
  }
  private async persist(): Promise<void> {
    if (!this.state) return;
    const snapshot = structuredClone(this.state);
    this.writes = this.writes.then(() => this.deps.save(snapshot));
    try {
      await this.writes;
    } catch {
      this.pause('TERMINAL_STORAGE_UNAVAILABLE');
    }
  }
  private trigger(event: Event): void {
    if (this.stopped || this.paused || !this.state) return;
    this.queued = event === 'terminal_heartbeat' && this.queued ? this.queued : event;
    if (!this.working) void this.drain();
  }
  private async drain(): Promise<void> {
    this.working = true;
    try {
      while (this.queued && !this.stopped && !this.paused) {
        const event = this.queued;
        this.queued = null;
        try {
          await this.send(event);
        } catch {
          this.failure('TERMINAL_REPORT_FAILED');
        }
      }
    } finally {
      this.working = false;
    }
  }
  private async send(event: Event): Promise<void> {
    const state = this.state;
    if (!state) return;
    const observation = ++this.observation;
    const accountRevision = state.accountRevision;
    const targetRevision = this.targetRevision;
    const valid = () =>
      !this.stopped &&
      !this.paused &&
      observation === this.observation &&
      accountRevision === state.accountRevision &&
      targetRevision === this.targetRevision;
    const target = await timed(this.deps.target());
    if (!valid()) return;
    if (!target) {
      this.failure('TERMINAL_REPORT_TARGET_UNCONFIGURED');
      return;
    }
    const key = `${target.origin}/${target.channel}`;
    if (this.targetKey !== key) {
      this.pending = null;
      this.targetKey = key;
      event = 'terminal_registered';
    }
    const health = record(await timed(this.deps.health(target)));
    if (!valid()) return;
    if (health?.storage !== 'ok' || health?.deviceReportSchemaVersion !== 1) {
      this.failure('TERMINAL_REPORT_PLATFORM_UNSUPPORTED');
      return;
    }
    // Reuse byte-identical retries until a newer snapshot replaces them.
    let pending = this.pending;
    if (
      !pending ||
      pending.accountRevision !== accountRevision ||
      pending.targetRevision !== targetRevision ||
      event === 'terminal_heartbeat'
    ) {
      let account: Pick<TerminalReport, 'baitongAccount' | 'baitongSessionState'> = { baitongSessionState: 'unknown' };
      const action = state.action;
      if (action?.kind === 'logout') {
        account = { baitongSessionState: 'signed_out', baitongAccount: null };
      } else if (action?.kind === 'login' && action.acknowledgedTarget !== key) {
        account = { baitongSessionState: 'authenticated', baitongAccount: action.account };
      } else {
        try {
          const status = await timed(this.deps.status());
          if (!valid()) return;
          const observed = status.session?.account?.trim();
          if (observed && status.session.cookie_state === 'valid') {
            account = { baitongSessionState: 'authenticated', baitongAccount: observed };
          } else if (status.session?.cookie_state === 'expired' || status.session?.state === 'expired') {
            account = { baitongSessionState: 'expired', ...(observed ? { baitongAccount: observed } : {}) };
          }
        } catch {
          /* A failed observation still permits a terminal contact snapshot. */
        }
      }
      if (!valid()) return;
      if (state.reportSequence >= Number.MAX_SAFE_INTEGER) {
        this.pause('TERMINAL_SEQUENCE_EXHAUSTED');
        return;
      }
      const body: TerminalReport = {
        ...this.deps.machine(),
        product: 'aionui',
        reportSchemaVersion: 1,
        deviceId: state.deviceId,
        reportSequence: ++state.reportSequence,
        event,
        channel: target.channel,
        ...account,
      };
      pending = { target, targetRevision, accountRevision, body, bytes: JSON.stringify(body) };
      this.pending = pending;
      await this.persist();
      if (!valid()) return;
    }
    const result = await timed(this.deps.report(target, pending.bytes));
    if (!valid() || this.pending !== pending) return;
    const confirmation = record(result.body);
    if (
      result.status === 409 &&
      Number.isSafeInteger(confirmation?.currentReportSequence) &&
      (confirmation?.currentReportSequence as number) > state.reportSequence
    ) {
      state.reportSequence = confirmation?.currentReportSequence as number;
      this.pending = null;
      await this.persist();
      this.trigger(event);
      return;
    }
    if (
      result.status !== 200 ||
      confirmation?.ok !== true ||
      confirmation.reportSchemaVersion !== 1 ||
      confirmation.deviceId !== state.deviceId ||
      confirmation.reportSequence !== pending.body.reportSequence ||
      typeof confirmation.receivedAt !== 'string' ||
      !Number.isFinite(Date.parse(confirmation.receivedAt)) ||
      !(
        (confirmation.applied === true && confirmation.disposition === 'applied') ||
        (confirmation.applied === false && confirmation.disposition === 'duplicate')
      )
    ) {
      this.failure('TERMINAL_REPORT_ACK_INVALID');
      return;
    }
    if (state.action?.revision === accountRevision) {
      state.action.acknowledgedTarget = key;
      await this.persist();
      if (!valid()) return;
    }
    this.pending = null;
    if (this.lastFailure) this.deps.log('TERMINAL_REPORT_RECOVERED');
    this.lastFailure = null;
  }
}
