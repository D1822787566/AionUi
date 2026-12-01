import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ReportTarget, TerminalState } from './types';

export function parseReportTarget(value: string | null): ReportTarget | null {
  if (!value) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('INVALID_REPORT_TARGET');
  }
  if (url.origin === 'https://static.aionui.com') return null;
  const match = /^\/releases\/aionui\/(stable|beta|dev)\/?$/.exec(url.pathname);
  if (url.pathname !== '/' && !match) throw new Error('INVALID_REPORT_TARGET');
  return { origin: url.origin, channel: (match?.[1] ?? 'stable') as ReportTarget['channel'] };
}
export function validateTerminalState(value: unknown): TerminalState {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !['deviceId', 'reportSequence', 'accountRevision', 'action'].includes(key))
  )
    throw new Error('INVALID_TERMINAL_STATE');
  const state = value as TerminalState;
  if (
    typeof state.deviceId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(state.deviceId) ||
    !Number.isSafeInteger(state.reportSequence) ||
    state.reportSequence < 0 ||
    !Number.isSafeInteger(state.accountRevision) ||
    state.accountRevision < 0
  )
    throw new Error('INVALID_TERMINAL_STATE');
  if (
    state.action !== undefined &&
    (!state.action ||
      typeof state.action !== 'object' ||
      Array.isArray(state.action) ||
      Object.keys(state.action).some(
        (key) => !['kind', 'operationId', 'account', 'revision', 'acknowledgedTarget'].includes(key)
      ) ||
      !['login', 'logout'].includes(state.action.kind) ||
      typeof state.action.operationId !== 'string' ||
      !state.action.operationId ||
      state.action.operationId.length > 128 ||
      state.accountRevision < 1 ||
      state.action.revision !== state.accountRevision ||
      (state.action.acknowledgedTarget !== undefined && typeof state.action.acknowledgedTarget !== 'string') ||
      (state.action.kind === 'logout' && state.action.account !== undefined) ||
      (state.action.kind === 'login' &&
        (typeof state.action.account !== 'string' ||
          !state.action.account.trim() ||
          [...state.action.account].length > 256)))
  ) {
    throw new Error('INVALID_TERMINAL_STATE');
  }
  return state;
}
export function terminalStateFile(directory: string) {
  const file = path.join(directory, 'terminal-registration.json');
  const save = async (state: TerminalState): Promise<void> => {
    const temporary = `${file}.${randomUUID()}.tmp`;
    await fs.mkdir(directory, { recursive: true });
    try {
      await fs.writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
      for (let attempt = 0; ; attempt++) {
        try {
          await fs.rename(temporary, file);
          break;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          // Windows readers and antivirus scanners can briefly deny replacement.
          // Keep the old complete file until the same atomic rename succeeds.
          if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '') || attempt >= 5)
            throw error;
          await delay(25 * 2 ** attempt);
        }
      }
    } finally {
      await fs.rm(temporary, { force: true });
    }
  };
  return {
    save,
    async load(): Promise<TerminalState> {
      try {
        return validateTerminalState(JSON.parse(await fs.readFile(file, 'utf8')));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        const state: TerminalState = { deviceId: randomUUID(), reportSequence: 0, accountRevision: 0 };
        await save(state);
        return state;
      }
    },
  };
}
