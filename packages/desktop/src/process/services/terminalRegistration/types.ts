import type { BaitongStatus } from '@/common/types/baitong';

export type AccountAction = { kind: 'login' | 'logout'; operationId: string; account?: string };
export type TerminalState = {
  deviceId: string;
  reportSequence: number;
  accountRevision: number;
  action?: AccountAction & { revision: number; acknowledgedTarget?: string };
};
export type ReportTarget = { origin: string; channel: 'stable' | 'beta' | 'dev' };
export type TerminalReport = {
  reportSchemaVersion: 1;
  reportSequence: number;
  deviceId: string;
  product: 'aionui';
  event: 'terminal_registered' | 'terminal_heartbeat' | 'terminal_account_changed';
  appVersion: string;
  channel: ReportTarget['channel'];
  hostname: string;
  osPlatform: string;
  osVersion: string;
  arch: string;
  baitongSessionState: 'authenticated' | 'signed_out' | 'expired' | 'unknown';
  baitongAccount?: string | null;
};
export type TerminalRegistrationDependencies = {
  load: () => Promise<TerminalState>;
  save: (state: TerminalState) => Promise<void>;
  target: () => Promise<ReportTarget | null>;
  status: () => Promise<BaitongStatus>;
  health: (target: ReportTarget) => Promise<unknown>;
  report: (target: ReportTarget, bytes: string) => Promise<{ status: number; body: unknown }>;
  machine: () => Pick<TerminalReport, 'appVersion' | 'hostname' | 'osPlatform' | 'osVersion' | 'arch'>;
  log: (code: string) => void;
};
