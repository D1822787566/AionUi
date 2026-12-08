import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { inputNode, type TextInputHandle } from '../Capabilities/selection';
import { usePromptTemplates } from './data';
import type { PromptChoice } from './types';

export type PromptAnchor = {
  userId: string;
  target: string;
  instance: string;
  sourceEpoch: number;
  draftRevision: number;
  before: string;
  start: number;
  end: number;
};
/** DOM textarea offsets and JS slice both use UTF-16 code units. */
export function computePromptInsertion(
  before: string,
  start: number,
  end: number,
  body: string
): { text: string; caret: number } {
  const from = Math.min(before.length, Math.max(0, start));
  const to = Math.min(before.length, Math.max(from, end));
  return { text: before.slice(0, from) + body + before.slice(to), caret: from + body.length };
}
export function usePromptInsertion(options: {
  input: string;
  setInput: (text: string) => void;
  target: string;
  getTextarea: () => TextInputHandle | null;
  isComposing: React.RefObject<boolean>;
  active?: boolean;
}) {
  const data = usePromptTemplates();
  const instance = useRef(crypto.randomUUID());
  const live = useRef(options);
  live.current = options;
  const revision = useRef({ text: options.input, number: 0, target: options.target });
  if (revision.current.text !== options.input || revision.current.target !== options.target) {
    revision.current = { text: options.input, number: revision.current.number + 1, target: options.target };
  }
  const [request, setRequest] = useState<{ id: number; command: boolean }>();
  const [undo, setUndo] = useState<{ anchor: PromptAnchor; after: string; revision: number }>();
  const focus = useRef<{ target: string; text: string; start: number; end: number } | undefined>(undefined);
  const dataRef = useRef(data);
  dataRef.current = data;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const capture = (command = false): PromptAnchor | undefined => {
    if (live.current.isComposing.current || live.current.active === false) return;
    const before = live.current.input;
    const textarea = live.current.getTextarea();
    const validSelection = textarea?.value === before;
    const commandRange = command && /^\/\S*\s*$/.test(before);
    return {
      userId: dataRef.current?.userId ?? '',
      target: live.current.target,
      instance: instance.current,
      sourceEpoch: dataRef.current?.sourceEpoch ?? 0,
      draftRevision: revision.current.number,
      before,
      start: commandRange ? 0 : validSelection ? textarea.selectionStart : before.length,
      end: commandRange ? before.length : validSelection ? textarea.selectionEnd : before.length,
    };
  };
  const valid = (anchor: PromptAnchor): boolean =>
    Boolean(
      mounted.current &&
      dataRef.current?.userId === anchor.userId &&
      dataRef.current.sourceEpoch === anchor.sourceEpoch &&
      live.current.active !== false &&
      live.current.target === anchor.target &&
      instance.current === anchor.instance &&
      live.current.input === anchor.before &&
      revision.current.number === anchor.draftRevision &&
      !live.current.isComposing.current
    );
  const insert = async (choice: PromptChoice, anchor?: PromptAnchor): Promise<boolean> => {
    if (!anchor || !valid(anchor) || !dataRef.current?.usable(choice)) return false;
    if (!(await dataRef.current.verifyUser(anchor.userId)) || !valid(anchor) || !dataRef.current?.usable(choice))
      return false;
    const result = computePromptInsertion(anchor.before, anchor.start, anchor.end, choice.body);
    focus.current = { target: anchor.target, text: result.text, start: result.caret, end: result.caret };
    live.current.setInput(result.text);
    setUndo({
      anchor,
      after: result.text,
      revision: revision.current.number + (result.text === anchor.before ? 0 : 1),
    });
    return true;
  };
  const undoValid = Boolean(
    undo &&
    undo.anchor.userId === data?.userId &&
    undo.anchor.sourceEpoch === data?.sourceEpoch &&
    undo.anchor.target === options.target &&
    undo.after === options.input &&
    undo.revision === revision.current.number &&
    options.active !== false
  );
  useEffect(() => {
    if (undo && !undoValid) setUndo(undefined);
  }, [undo, undoValid]);
  useLayoutEffect(() => {
    const pending = focus.current;
    if (!pending) return;
    if (pending.target !== options.target || options.active === false) {
      focus.current = undefined;
      return;
    }
    if (pending.text !== options.input) return;
    const textarea = options.getTextarea();
    if (!textarea) return;
    const restore = (): void => {
      textarea.focus();
      textarea.setSelectionRange(pending.start, pending.end);
    };
    restore();
    if (inputNode(textarea).contains(textarea.ownerDocument.activeElement)) {
      focus.current = undefined;
      return;
    }
    // The picker may still be releasing its focus lock during this commit.
    const frame = requestAnimationFrame(() => {
      if (focus.current !== pending || !textarea.isConnected) return;
      focus.current = undefined;
      restore();
    });
    return () => cancelAnimationFrame(frame);
  }, [options.input, options.getTextarea, options.target, options.active, undo]);
  return {
    capture,
    insert,
    request,
    bind: (anchor: PromptAnchor): PromptAnchor | undefined => {
      if (anchor.userId) return anchor;
      const current = capture();
      return current?.userId &&
        current.draftRevision === anchor.draftRevision &&
        current.before === anchor.before &&
        current.target === anchor.target &&
        current.instance === anchor.instance
        ? { ...anchor, userId: current.userId, sourceEpoch: current.sourceEpoch }
        : undefined;
    },
    requestPicker: (command = false): void => {
      if (!live.current.isComposing.current) setRequest((old) => ({ id: (old?.id ?? 0) + 1, command }));
    },
    invalidate: (): void => {
      focus.current = undefined;
      setUndo(undefined);
      revision.current.number++;
    },
    handleUndoKeyDown: (event: React.KeyboardEvent): boolean => {
      if (
        !undo ||
        !undoValid ||
        live.current.isComposing.current ||
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        !(event.ctrlKey || event.metaKey) ||
        event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'z'
      ) {
        return false;
      }
      event.preventDefault();
      focus.current = {
        target: undo.anchor.target,
        text: undo.anchor.before,
        start: undo.anchor.start,
        end: undo.anchor.end,
      };
      live.current.setInput(undo.anchor.before);
      setUndo(undefined);
      return true;
    },
  };
}
export type PromptInsertion = ReturnType<typeof usePromptInsertion>;
