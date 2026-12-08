import React, { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { capabilityToken, type CapabilityMention } from '@/common/chat/slash/capabilities';
import { matchedCapabilities } from '@/renderer/components/chat/SendBox/Capabilities';
import CompactInput from '@/renderer/components/chat/SendBox/Capabilities/CompactInput';
import type { TextInputHandle } from '@/renderer/components/chat/SendBox/Capabilities/selection';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) => (options?.name ? `${key}:${options.name}` : key),
  }),
}));
afterEach(cleanup);
const mention: CapabilityMention = { kind: 'skill', key: 'report', name: '报告😀', start: 3, end: 0 };
mention.end = mention.start + capabilityToken(mention).length;
const text = `请用 ${capabilityToken(mention)} 完成\n下一行😀`;
function Harness({ onRemove = vi.fn(), onChange = vi.fn(), disabled = false } = {}) {
  const [value, setValue] = useState(text);
  const ref = useRef<TextInputHandle>(null);
  return (
    <>
      <CompactInput
        ref={ref}
        value={value}
        mentions={[mention]}
        references={[]}
        disabled={disabled}
        onChange={(text) => {
          setValue(text);
          onChange(text);
        }}
        onCaretChange={vi.fn()}
        onRemove={onRemove}
        onKeyDownCapture={vi.fn()}
        onPaste={vi.fn()}
        onFocus={vi.fn()}
        onBlur={vi.fn()}
        onMouseDown={vi.fn()}
        onTouchStart={vi.fn()}
        onCompositionStartCapture={vi.fn()}
        onCompositionEndCapture={vi.fn()}
      />
      <output data-testid='value'>{value}</output>
      <button
        onClick={() => {
          ref.current?.focus();
          ref.current?.setSelectionRange(mention.end, mention.end);
        }}
      >
        select
      </button>
      <button onClick={() => setValue(`😀 ${value}`)}>prefix</button>
    </>
  );
}
const editor = () => EditorView.findFromDOM(screen.getByTestId('sendbox-compact-input'))!;
describe('compact capability editing', () => {
  it('shows an icon/name widget without serialized brackets while retaining the complete serialized document', async () => {
    render(<Harness />);
    await screen.findByRole('button', { name: 'conversation.capabilities.remove:报告😀' });
    expect(screen.getByTestId('sendbox-compact-input')).not.toHaveTextContent('[Skill');
    expect(editor().state.doc.toString()).toBe(text);
  });
  it('maps UTF-16 selections at the compact widget boundary', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'select' }));
    expect(editor().state.selection.main.from).toBe(mention.end);
    act(() => editor().dispatch({ changes: { from: mention.end, insert: '✨' } }));
    expect(screen.getByTestId('value').textContent).toBe(text.slice(0, mention.end) + '✨' + text.slice(mention.end));
  });
  it('removes only through the explicit remove action and preserves keyboard reachability', async () => {
    const onRemove = vi.fn();
    render(<Harness onRemove={onRemove} />);
    const remove = await screen.findByRole('button', { name: 'conversation.capabilities.remove:报告😀' });
    remove.focus();
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledWith(mention);
    expect(editor().state.doc.toString()).toBe(text);
  });
  it('does not run the submit interception for a key on a widget remove button', async () => {
    render(<Harness />);
    const button = await screen.findByRole('button', { name: 'conversation.capabilities.remove:报告😀' });
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  });
  it('keeps plain pasted token-shaped text unbound without a saved reference', () => {
    const fake = `[MCP · guessed ×]`;
    expect(matchedCapabilities(fake, [])).toEqual([]);
    expect(matchedCapabilities(text, [{ ...mention, key: '', start: mention.start }])).toEqual([]);
  });
  it('rejects mismatched and overlapping stored ranges instead of rebinding by name', () => {
    expect(matchedCapabilities(text, [{ ...mention, start: 0 }])).toEqual([]);
    expect(matchedCapabilities(text, [mention, { ...mention }])).toEqual([]);
  });
  it('updates an externally restored document without mutating its serialized bytes', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'prefix' }));
    await waitFor(() => expect(editor().state.doc.toString()).toBe(`😀 ${text}`));
    expect(screen.getByTestId('value').textContent).toBe(`😀 ${text}`);
  });
});
