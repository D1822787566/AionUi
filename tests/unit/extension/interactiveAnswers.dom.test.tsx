import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withInteractiveSummaries, summarizeSpec } from '@/common/chat/interactive/summary';
import { buildFrameDocument, validFrameMessage } from '@/renderer/components/Markdown/InteractiveAnswer/frame';
import { InteractiveAnswerContext } from '@/renderer/components/Markdown/InteractiveAnswer/context';
import CodeBlock from '@/renderer/components/Markdown/CodeBlock';
import ReactMarkdown from 'react-markdown';
import MarkdownView from '@/renderer/components/Markdown';
import { interactiveSourceLines } from '@/common/chat/interactive/sourceLines';
import { stripThinkTags } from '@/renderer/utils/chat/thinkTagFilter';
vi.mock('@/renderer/components/Markdown/InteractiveAnswer', () => ({
  default: (props: { line: number; message: string }) => (
    <div data-testid='answer-frame'>
      {props.message}:{props.line}
    </div>
  ),
}));
vi.mock('@/renderer/components/Markdown/MermaidBlock', () => ({ default: () => null }));
vi.mock('@/renderer/components/Markdown/WavedromBlock', () => ({ default: () => null }));
vi.mock('@/renderer/components/Markdown/ShadowView', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);

describe('native assistant fence boundary', () => {
  it('renders interactive content outside code preformatting in the production Markdown component', () => {
    const { container } = render(
      <InteractiveAnswerContext.Provider value={{ conversation: 'c', message: 'm', settled: true }}>
        <MarkdownView>{'```dsh-ui\n{"items":[]}\n```'}</MarkdownView>
      </InteractiveAnswerContext.Provider>
    );
    expect(screen.getByTestId('answer-frame')).toBeTruthy();
    expect(container.querySelector('pre [data-testid="answer-frame"]')).toBeNull();
  });
  it('uses persisted lines through the real Markdown parser after think removal and trimming', () => {
    const original = '<think>\nreasoning\n</think>\n\nAnswer\n\n```dsh-ui\n{"items":[]}\n```';
    const visible = stripThinkTags(original).trim();
    render(
      <InteractiveAnswerContext.Provider
        value={{
          conversation: 'c',
          message: 'm',
          settled: true,
          sourceLines: interactiveSourceLines(original, visible),
        }}
      >
        <ReactMarkdown components={{ code: (props) => <CodeBlock {...props}>{String(props.children)}</CodeBlock> }}>
          {visible}
        </ReactMarkdown>
      </InteractiveAnswerContext.Provider>
    );
    expect(screen.getByTestId('answer-frame').textContent).toBe('m:7');
  });
  it('keeps repeated blocks distinct and refuses ambiguous removed examples', () => {
    const fence = '```dsh-ui\n{"items":[]}\n```';
    expect(interactiveSourceLines(`${fence}\n\n${fence}`, `${fence}\n${fence}`)).toEqual({ 1: 1, 4: 5 });
    expect(interactiveSourceLines(`${fence}\n${fence}`, fence)).toEqual({});
    expect(interactiveSourceLines(`> ${fence}`, `> ${fence}`)).toEqual({});
    expect(interactiveSourceLines('```dsh-ui\n{}', '```dsh-ui\n{}')).toEqual({});
  });
  it('recognizes the full hyphenated language and the host-owned block line', () => {
    render(
      <InteractiveAnswerContext.Provider value={{ conversation: 'c', message: 'm', settled: true }}>
        <CodeBlock className='language-dsh-ui' node={{ position: { start: { line: 8 } } }}>
          {'{"items":[]}\n'}
        </CodeBlock>
      </InteractiveAnswerContext.Provider>
    );
    expect(screen.getByTestId('answer-frame').textContent).toBe('m:8');
  });
  it('does not activate examples outside the assistant context', () => {
    render(<CodeBlock className='language-dsh-ui'>{'{"items":[]}\n'}</CodeBlock>);
    expect(screen.queryByTestId('answer-frame')).toBeNull();
  });
  it('does not guess the identity of a fence missing source positions', () => {
    render(
      <InteractiveAnswerContext.Provider value={{ conversation: 'c', message: 'm', settled: true }}>
        <CodeBlock className='language-dsh-ui'>{'{"items":[]}\n'}</CodeBlock>
      </InteractiveAnswerContext.Provider>
    );
    expect(screen.queryByTestId('answer-frame')).toBeNull();
  });
});
describe('opaque plugin frame contract', () => {
  const block = {
    protocol: 'dsh-ui/1',
    fingerprint: 'hash',
    spec: { title: '</script><script>alert(1)</script>', items: [] },
    error: null,
    state: null,
    interactive: true,
  };
  it('escapes model JSON and denies every external resource class', () => {
    const doc = buildFrameDocument(
      { script: 'window.loaded=true;', style: 'body{}', protocol: 'dsh-ui/1' },
      block,
      'test-token',
      { submit: 'Submit', error: 'Failed' }
    );
    expect(doc).not.toContain('"title":"</script>');
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toContain("frame-src 'none'");
  });
  it('rejects wrong frames, tokens, origin, unknown methods and oversized payloads', () => {
    const source = window;
    const valid = { type: 'state', token: 'secret', payload: { fields: { x: '1' } } };
    for (const event of [
      new MessageEvent('message', { source, origin: 'https://example.com', data: valid }),
      new MessageEvent('message', { source, origin: 'null', data: { ...valid, token: 'wrong' } }),
      new MessageEvent('message', { source, origin: 'null', data: { ...valid, type: 'exec' } }),
      new MessageEvent('message', { source, origin: 'null', data: { ...valid, payload: 'x'.repeat(40001) } }),
    ])
      expect(validFrameMessage(event, source, 'secret')).toBe(false);
    expect(
      validFrameMessage(new MessageEvent('message', { source, origin: 'null', data: valid }), source, 'secret')
    ).toBe(true);
    expect(validFrameMessage(new MessageEvent('message', { origin: 'null', data: valid }), null, 'secret')).toBe(false);
  });
});
describe('readable copy and export', () => {
  it('retains prose and raw fences while adding actual static table data', () => {
    const text = 'Conclusion\n```dsh-ui\n{"items":[{"type":"table","columns":["Cost"],"rows":[[42]]}]}\n```';
    expect(withInteractiveSummaries(text)).toContain('Cost\n42');
    expect(withInteractiveSummaries(text)).toContain('Conclusion');
    expect(withInteractiveSummaries(text)).toContain('```dsh-ui');
  });
  it('leaves other code fences, quoted examples and truncated blocks unchanged', () => {
    for (const text of [
      '```markdown\n```dsh-ui\n{"items":[]}\n```',
      '> ```dsh-ui\n> {"items":[]}\n> ```',
      '```dsh-ui\n{broken',
      '```mermaid\ngraph TD; A-->B\n```',
    ])
      expect(withInteractiveSummaries(text)).toBe(text);
  });
  it('shows unsupported or absent data without executing markup', () => {
    expect(summarizeSpec({ items: [{ type: 'text', content: '<img src=https://example.com>' }] })).toEqual([
      '<img src=https://example.com>',
    ]);
    expect(summarizeSpec(null)).toEqual([]);
  });
});
