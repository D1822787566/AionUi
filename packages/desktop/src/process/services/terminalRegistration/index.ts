import { app, powerMonitor } from 'electron';
import * as os from 'node:os';
import log from 'electron-log';
import { ipcBridge } from '@/common';
import { httpRequest } from '@/common/adapter/httpBridge';
import type { BaitongStatus } from '@/common/types/baitong';
import { getExplicitUpdateBaseUrl } from '../updateFeed';
import { TerminalRegistrationService } from './service';
import { parseReportTarget, terminalStateFile } from './state';

let instance: TerminalRegistrationService | null = null;
export function startTerminalRegistration(): void {
  if (instance) {
    instance.sourceChanged();
    return;
  }
  const file = terminalStateFile(app.getPath('userData'));
  const service = new TerminalRegistrationService({
    ...file,
    target: async () => parseReportTarget(await getExplicitUpdateBaseUrl()),
    status: () =>
      httpRequest<BaitongStatus>('GET', '/api/baitong/status/observed', undefined, {
        signal: AbortSignal.timeout(5000),
      }),
    health: async (target) => {
      const response = await fetch(`${target.origin}/health`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      return response.status === 200 ? response.json() : null;
    },
    report: async (target, bytes) => {
      const response = await fetch(`${target.origin}/api/update/devices/report`, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: bytes,
        signal: AbortSignal.timeout(5000),
      });
      return { status: response.status, body: (await response.json()) as unknown };
    },
    machine: () => ({
      appVersion: app.getVersion(),
      hostname: os.hostname(),
      osPlatform: process.platform,
      osVersion: os.release(),
      arch: process.arch,
    }),
    log: (code) =>
      code === 'TERMINAL_REPORT_RECOVERED'
        ? log.info('[TerminalRegistration]', code)
        : log.warn('[TerminalRegistration]', code),
  });
  instance = service;
  log.info('[TerminalRegistration] started; intervalSeconds=600');
  ipcBridge.terminalRegistration.accountChanged.provider((action) => service.notify(action));
  ipcBridge.terminalRegistration.sourceChanged.provider(async () => {
    service.sourceChanged();
  });
  const resume = () => service.resume();
  powerMonitor.on('resume', resume);
  app.once('before-quit', () => {
    service.stop();
    powerMonitor.removeListener('resume', resume);
  });
  void service.start();
}
