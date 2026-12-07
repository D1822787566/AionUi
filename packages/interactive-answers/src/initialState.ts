import type { GenuiSpec } from './vendor/spec';
import type { BlockInteractionState } from './vendor/state/interaction-store';
import { walkGenuiNodes } from './vendor/state/walk-spec';

/** Display, calculation, durable state and explicit submission share the same visible defaults. */
export function initialInteractionState(spec: GenuiSpec, saved?: BlockInteractionState): BlockInteractionState {
  const fields: Record<string, string> = {};
  const answers: Record<string, string> = {};
  const multiAnswers: Record<string, string[]> = {};
  walkGenuiNodes(spec, (value) => {
    const node = value as unknown as Record<string, unknown>;
    const id = String(node.id ?? node.group ?? '');
    if (!id) return;
    if (node.type === 'input' && node.inputType !== 'password')
      fields[id] = String(node.value ?? (node.inputType === 'number' ? 0 : ''));
    if (node.type === 'slider') fields[id] = String(node.value ?? node.min ?? 0);
    if ((node.type === 'select' || node.type === 'radio') && Array.isArray(node.options)) {
      const selected = node.options[Number(node.selected)];
      if (typeof selected === 'string') (node.type === 'radio' ? answers : fields)[id] = selected;
    }
    if (node.type === 'checkbox') {
      const choices = (multiAnswers[id] ??= []);
      if (node.checked === true && typeof node.label === 'string') choices.push(node.label);
    }
  });
  return {
    fields: { ...fields, ...saved?.fields },
    answers: { ...answers, ...saved?.answers },
    multiAnswers: { ...multiAnswers, ...saved?.multiAnswers },
    locked: saved?.locked ?? false,
  };
}
