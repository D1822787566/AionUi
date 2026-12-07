export const INTERACTIVE_PLUGIN = 'interactive-answers';
export const INTERACTIVE_AVAILABILITY_KEY = 'interactive-plugin-availability';
export type InteractionState = {
  fields?: Record<string, string>;
  answers?: Record<string, string>;
  multiAnswers?: Record<string, string[]>;
  locked?: boolean;
};
export type BlockIdentity = { conversation: string; message: string; line: number };
export type Runtime = { script: string; style: string; protocol: string };
export type LocalPackage = {
  name: string;
  version: string;
  sha256: string;
  protocol: string;
  runnable: boolean;
  error: string | null;
};
export type InteractiveMode = { enabled: boolean; available: boolean; reason: string | null };
export type BlockResponse = {
  protocol: string;
  fingerprint: string;
  spec: Record<string, unknown> | null;
  error: string | null;
  state: InteractionState | null;
  interactive: boolean;
};
