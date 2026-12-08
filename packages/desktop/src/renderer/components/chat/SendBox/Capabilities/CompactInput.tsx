import type { CapabilityMention } from '@/common/chat/slash/capabilities';
import { reconcileCapabilityMentions } from '@/common/chat/slash/capabilities';
import { EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import React, { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { CapabilityToken, matchedCapabilities } from '.';
import type { TextInputHandle } from './selection';
import styles from './capabilities.module.css';

type Props = {
  value: string;
  mentions: CapabilityMention[];
  references: Array<{ start: number; end: number }>;
  disabled?: boolean;
  onChange: (text: string) => void;
  onCaretChange: (offset: number) => void;
  onRemove: (mention: CapabilityMention) => void;
  onKeyDownCapture: React.KeyboardEventHandler;
  onPaste: React.ClipboardEventHandler;
  onFocus: () => void;
  onBlur: () => void;
  onMouseDown: () => void;
  onTouchStart: () => void;
  onCompositionStartCapture: () => void;
  onCompositionEndCapture: () => void;
};

/** The document stays serialized; replace decorations supply real compact geometry. */
const CompactInput = forwardRef<TextInputHandle, Props>((props, ref) => {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const live = useRef(props);
  live.current = props;
  const refresh = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!host.current) return;
    class TokenWidget extends WidgetType {
      private root?: Root;
      constructor(readonly mention: CapabilityMention) {
        super();
      }
      eq(other: TokenWidget) {
        return JSON.stringify(this.mention) === JSON.stringify(other.mention);
      }
      toDOM() {
        const node = document.createElement('span');
        this.root = createRoot(node);
        this.root.render(
          <CapabilityToken mention={this.mention} onRemove={() => live.current.onRemove(this.mention)} />
        );
        return node;
      }
      destroy() {
        const root = this.root;
        // React may be committing the parent at the same time as CM destroys a widget.
        queueMicrotask(() => root?.unmount());
      }
    }
    const changed = StateEffect.define<null>();
    const decorations = (text: string, mentions: CapabilityMention[]) =>
      Decoration.set(
        [
          ...matchedCapabilities(text, mentions).map((mention) =>
            Decoration.replace({ widget: new TokenWidget(mention) }).range(mention.start, mention.end)
          ),
          ...live.current.references
            .filter(
              (range) =>
                range.end <= text.length &&
                range.start < range.end &&
                !mentions.some((m) => m.start < range.end && m.end > range.start)
            )
            .map((range) => Decoration.mark({ class: 'sendbox-editor-reference' }).range(range.start, range.end)),
        ],
        true
      );
    const tokens = StateField.define<DecorationSet>({
      create: (state) => decorations(state.doc.toString(), live.current.mentions),
      update: (value, transaction) => {
        if (transaction.effects.some((effect) => effect.is(changed)))
          return decorations(transaction.newDoc.toString(), live.current.mentions);
        if (transaction.docChanged)
          return decorations(
            transaction.newDoc.toString(),
            reconcileCapabilityMentions(
              transaction.startState.doc.toString(),
              transaction.newDoc.toString(),
              live.current.mentions
            )
          );
        return value;
      },
      provide: (field) => EditorView.decorations.from(field),
    });
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: live.current.value,
        extensions: [
          tokens,
          EditorView.atomicRanges.of((editor) => editor.state.field(tokens)),
          EditorView.lineWrapping,
          keymap.of(defaultKeymap),
          EditorView.contentAttributes.of({
            role: 'textbox',
            'aria-multiline': 'true',
            'data-testid': 'sendbox-compact-input',
          }),
          EditorState.readOnly.of(Boolean(live.current.disabled)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && update.state.doc.toString() !== live.current.value)
              live.current.onChange(update.state.doc.toString());
            if (update.selectionSet) live.current.onCaretChange(update.state.selection.main.head);
          }),
        ],
      }),
    });
    view.current = editor;
    refresh.current = () => {
      const value = live.current.value;
      editor.dispatch({
        ...(value !== editor.state.doc.toString()
          ? {
              changes: { from: 0, to: editor.state.doc.length, insert: value },
              selection: EditorSelection.cursor(Math.min(editor.state.selection.main.head, value.length)),
            }
          : {}),
        effects: changed.of(null),
      });
    };
    return () => {
      refresh.current = null;
      view.current = null;
      editor.destroy();
    };
  }, [props.disabled]);
  useLayoutEffect(() => {
    refresh.current?.();
  }, [props.value, props.mentions, props.references]);
  useImperativeHandle(
    ref,
    () => ({
      get value() {
        return view.current?.state.doc.toString() ?? live.current.value;
      },
      get selectionStart() {
        return view.current?.state.selection.main.from ?? 0;
      },
      get selectionEnd() {
        return view.current?.state.selection.main.to ?? 0;
      },
      get element() {
        return view.current?.contentDOM ?? host.current!;
      },
      get ownerDocument() {
        return host.current!.ownerDocument;
      },
      get isConnected() {
        return Boolean(host.current?.isConnected);
      },
      get offsetWidth() {
        return host.current?.offsetWidth ?? 0;
      },
      get scrollTop() {
        return view.current?.scrollDOM.scrollTop ?? 0;
      },
      get scrollLeft() {
        return view.current?.scrollDOM.scrollLeft ?? 0;
      },
      focus() {
        view.current?.focus();
      },
      setSelectionRange(start, end) {
        const editor = view.current;
        if (editor)
          editor.dispatch({
            selection: EditorSelection.range(
              Math.min(start, editor.state.doc.length),
              Math.min(end, editor.state.doc.length)
            ),
            scrollIntoView: true,
          });
      },
    }),
    []
  );
  return (
    <div
      className={styles.editor}
      ref={host}
      onKeyDownCapture={(event) => {
        if (!(event.target as HTMLElement).closest('button')) props.onKeyDownCapture(event);
      }}
      onPaste={props.onPaste}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onMouseDown={props.onMouseDown}
      onTouchStart={props.onTouchStart}
      onCompositionStartCapture={props.onCompositionStartCapture}
      onCompositionEndCapture={props.onCompositionEndCapture}
    />
  );
});
CompactInput.displayName = 'CompactInput';
export default CompactInput;
