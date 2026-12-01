import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TerminalRegistrationService } from '@/process/services/terminalRegistration/service';
import {
  parseReportTarget,
  terminalStateFile,
  validateTerminalState,
} from '@/process/services/terminalRegistration/state';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  TerminalRegistrationDependencies,
  TerminalReport,
  TerminalState,
} from '@/process/services/terminalRegistration/types';
import type { BaitongStatus } from '@/common/types/baitong';

const id = '59c0f49d-f1cd-4d91-80a0-2480b5a10001';
const status = (account = 'A') =>
  ({ session: { account, cookie_state: 'valid', state: 'authenticated' } }) as BaitongStatus;
const settle = () => vi.advanceTimersByTimeAsync(0);
function fixture(initial: TerminalState = { deviceId: id, reportSequence: 0, accountRevision: 0 }) {
  let disk = structuredClone(initial);
  const reports: TerminalReport[] = [];
  const deps: TerminalRegistrationDependencies = {
    load: vi.fn(async () => structuredClone(disk)),
    save: vi.fn(async (state) => {
      disk = structuredClone(state);
    }),
    target: vi.fn(async () => ({ origin: 'http://platform.local', channel: 'stable' })),
    status: vi.fn(async () => status()),
    health: vi.fn(async () => ({ storage: 'ok', deviceReportSchemaVersion: 1, status: 'degraded' })),
    report: vi.fn(async (_target, bytes) => {
      const body = JSON.parse(bytes) as TerminalReport;
      reports.push(body);
      return {
        status: 200,
        body: {
          ok: true,
          reportSchemaVersion: 1,
          deviceId: id,
          reportSequence: body.reportSequence,
          applied: true,
          disposition: 'applied',
          receivedAt: new Date().toISOString(),
        },
      };
    }),
    machine: () => ({ appVersion: '3.1.3', hostname: 'fixture', osPlatform: 'win32', osVersion: '10.0', arch: 'x64' }),
    log: vi.fn(),
  };
  const service = new TerminalRegistrationService(deps);
  return { service, deps, reports, disk: () => disk };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-19T00:00:00Z'));
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('terminal registration', () => {
  it('registers without an update check and reports at 600 seconds with one timer', async () => {
    const f = fixture();
    await f.service.start();
    await f.service.start();
    await settle();
    expect(f.reports).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(599_000);
    expect(f.reports).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.reports).toHaveLength(2);
    f.service.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(f.reports).toHaveLength(2);
  });
  it('invalidates an account read started before logout and keeps logout after unknown observations and restart', async () => {
    const f = fixture();
    let release!: (value: BaitongStatus) => void;
    vi.mocked(f.deps.status).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    await f.service.start();
    await settle();
    await f.service.notify({ kind: 'logout', operationId: 'logout-1' });
    release(status('A'));
    await settle();
    expect(f.reports[0]?.baitongSessionState).toBe('signed_out');
    expect(f.reports[0]?.baitongAccount).toBeNull();
    const second = fixture(f.disk());
    f.service.stop();
    await second.service.start();
    await settle();
    expect(second.reports[0]?.baitongSessionState).toBe('signed_out');
  });
  it('does not clear a new login pending mark when an old logout acknowledgement arrives', async () => {
    const f = fixture();
    await f.service.start();
    await settle();
    let finish!: (value: { status: number; body: unknown }) => void;
    vi.mocked(f.deps.report).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await f.service.notify({ kind: 'logout', operationId: 'out' });
    await settle();
    await f.service.notify({ kind: 'login', account: 'B', operationId: 'in' });
    const sequence = f.disk().reportSequence;
    finish({
      status: 200,
      body: {
        ok: true,
        reportSchemaVersion: 1,
        deviceId: id,
        reportSequence: sequence,
        applied: true,
        disposition: 'applied',
        receivedAt: new Date().toISOString(),
      },
    });
    await settle();
    expect(f.reports.at(-1)?.baitongAccount).toBe('B');
    expect(f.disk().action?.kind).toBe('login');
    await f.service.notify({ kind: 'login', account: 'B', operationId: 'in' });
    await settle();
    expect(f.disk().accountRevision).toBe(2);
  });
  it('rejects legacy health and invalid confirmations without acknowledging logout', async () => {
    const f = fixture();
    vi.mocked(f.deps.health).mockResolvedValue({ storage: 'ok', deviceReportSchemaVersion: '1' });
    await f.service.start();
    await settle();
    expect(f.deps.report).not.toHaveBeenCalled();
    vi.mocked(f.deps.health).mockResolvedValue({ storage: 'ok', deviceReportSchemaVersion: 1 });
    vi.mocked(f.deps.report).mockResolvedValue({ status: 200, body: { ok: true } });
    await f.service.notify({ kind: 'logout', operationId: 'out' });
    await settle();
    expect(f.disk().action?.acknowledgedTarget).toBeUndefined();
  });
  it('sends unknown without an account on observation failure and pauses when state cannot persist', async () => {
    const f = fixture();
    vi.mocked(f.deps.status).mockRejectedValue(new Error('offline'));
    await f.service.start();
    await settle();
    expect(f.reports[0]?.baitongSessionState).toBe('unknown');
    expect(f.reports[0]).not.toHaveProperty('baitongAccount');
    vi.mocked(f.deps.save).mockRejectedValue(new Error('read-only'));
    await f.service.notify({ kind: 'logout', operationId: 'out' });
    await settle();
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(f.reports).toHaveLength(1);
  });
  it('reports a successful login immediately while the model worker is still starting', async () => {
    const f = fixture();
    vi.mocked(f.deps.status).mockResolvedValue({
      adapter: { state: 'stopped' },
      session: { state: 'unknown', account: 'fixture-account', credential_state: 'ready', cookie_state: 'unknown' },
    } as BaitongStatus);
    await f.service.start();
    await settle();
    expect(f.reports[0]?.baitongSessionState).toBe('unknown');
    await f.service.notify({ kind: 'login', operationId: 'cookie-login', account: 'fixture-account' });
    await settle();
    expect(f.reports.at(-1)).toMatchObject({
      event: 'terminal_account_changed',
      baitongSessionState: 'authenticated',
      baitongAccount: 'fixture-account',
    });
    expect(f.reports.at(-1)?.deviceId).toBe(f.reports[0]?.deviceId);
  });
  it('coalesces timer and resume and resumes the 600 second period from the resume check', async () => {
    const f = fixture();
    await f.service.start();
    await settle();
    await vi.advanceTimersByTimeAsync(600_000);
    f.service.resume();
    await settle();
    expect(f.reports).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(f.reports).toHaveLength(3);
  });
  it('ignores a timed-out status response that arrives after a successful new login', async () => {
    const f = fixture();
    let release!: (value: BaitongStatus) => void;
    vi.mocked(f.deps.status).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    await f.service.start();
    await settle();
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.reports[0]?.baitongSessionState).toBe('unknown');
    await f.service.notify({ kind: 'login', operationId: 'new-login', account: 'B' });
    await settle();
    release(status('A'));
    await settle();
    expect(f.reports.at(-1)?.baitongAccount).toBe('B');
    expect(f.disk().action?.account).toBe('B');
  });
  it('raises and persists the sequence floor on a stale response before collecting a fresh snapshot', async () => {
    const f = fixture();
    vi.mocked(f.deps.report).mockResolvedValueOnce({
      status: 409,
      body: {
        error: { code: 'STALE_DEVICE_REPORT' },
        currentReportSequence: 100,
      },
    });
    await f.service.start();
    await settle();
    expect(f.reports[0]?.reportSequence).toBe(101);
    expect(f.disk().reportSequence).toBe(101);
    expect(f.deps.status).toHaveBeenCalledTimes(2);
  });
  it('does not accept an old target acknowledgement after a source change and registers with the new target', async () => {
    const f = fixture();
    await f.service.start();
    await settle();
    let release!: (value: { status: number; body: unknown }) => void;
    vi.mocked(f.deps.report).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    await f.service.notify({ kind: 'logout', operationId: 'logout' });
    await settle();
    const oldSequence = f.disk().reportSequence;
    vi.mocked(f.deps.target).mockResolvedValue({ origin: 'http://second.local', channel: 'beta' });
    f.service.sourceChanged();
    release({
      status: 200,
      body: {
        ok: true,
        reportSchemaVersion: 1,
        deviceId: id,
        reportSequence: oldSequence,
        applied: true,
        disposition: 'applied',
        receivedAt: new Date().toISOString(),
      },
    });
    await settle();
    expect(f.reports.at(-1)?.event).toBe('terminal_registered');
    expect(f.reports.at(-1)?.baitongSessionState).toBe('signed_out');
    expect(f.disk().action?.acknowledgedTarget).toBe('http://second.local/beta');
  });
  it('pauses on an unreadable identity instead of sending with a new identity', async () => {
    const f = fixture();
    vi.mocked(f.deps.load).mockRejectedValue(new Error('invalid state file'));
    await f.service.start();
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(f.deps.report).not.toHaveBeenCalled();
    expect(f.deps.save).not.toHaveBeenCalled();
    expect(f.deps.log).toHaveBeenCalledWith('TERMINAL_STORAGE_UNAVAILABLE');
  });
});
describe('terminal identity and target', () => {
  it('keeps the persistent device and logout evidence across repeated real file replacements and reloads', async () => {
    vi.useRealTimers();
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'terminal-persistence-'));
    const store = terminalStateFile(directory);
    try {
      const original = await store.load();
      for (let revision = 1; revision <= 12; revision++) {
        await store.save({
          ...original,
          reportSequence: revision,
          accountRevision: revision,
          action: { kind: 'logout', operationId: `out-${revision}`, revision },
        });
        const reloaded = await terminalStateFile(directory).load();
        expect(reloaded.deviceId).toBe(original.deviceId);
        expect(reloaded.reportSequence).toBe(revision);
        expect(reloaded.action?.kind).toBe('logout');
      }
      await fs.writeFile(path.join(directory, 'terminal-registration.json'), 'broken');
      await expect(store.load()).rejects.toThrow();
      expect(await fs.readFile(path.join(directory, 'terminal-registration.json'), 'utf8')).toBe('broken');
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
  it('uses the configured origin and rejects ambiguous or public targets', () => {
    expect(parseReportTarget('http://intranet:8080/releases/aionui/beta')?.channel).toBe('beta');
    expect(parseReportTarget('https://static.aionui.com/releases')).toBeNull();
    expect(() => parseReportTarget('http://intranet/other')).toThrow('INVALID_REPORT_TARGET');
    expect(() => validateTerminalState({ deviceId: id, reportSequence: -1, accountRevision: 0 })).toThrow(
      'INVALID_TERMINAL_STATE'
    );
  });
});
