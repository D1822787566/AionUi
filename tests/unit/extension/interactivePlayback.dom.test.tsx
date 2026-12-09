import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DiagramNode } from '../../../packages/interactive-answers/src/vendor/blocks/diagram';
import { setLocale } from '../../../packages/interactive-answers/src/vendor/i18n/runtime';
import type { GenuiDiagram } from '../../../packages/interactive-answers/src/vendor/spec';

const diagram: GenuiDiagram = {
  type: 'diagram',
  kind: 'flowchart',
  title: '流程',
  nodes: [
    { id: 'a', label: '请求' },
    { id: 'b', label: '检查' },
    { id: 'c', label: '回答' },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ],
  steps: [
    { title: '第一步', description: '收到请求', nodes: ['a'], edges: [] },
    { title: '第二步', description: '开始检查', nodes: ['b'], edges: [0] },
    { title: '第三步', description: '形成回答', nodes: ['c'], edges: [1] },
  ],
};

beforeEach(() => {
  setLocale('zh');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setLocale('en');
});
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it('keeps the complete topology and advances narration and highlights on one clock', () => {
  const view = render(<DiagramNode node={diagram} />);
  expect(view.container.querySelectorAll('[data-playback-node]')).toHaveLength(3);
  expect(view.container.querySelector('[data-active="true"]')?.getAttribute('data-playback-node')).toBe('a');
  fireEvent.click(view.getByRole('button', { name: '播放' }));
  advance(2500);
  expect(view.getByText('开始检查')).toBeTruthy();
  expect(view.container.querySelector('[data-active="true"]')?.getAttribute('data-playback-node')).toBe('b');
  expect(view.container.querySelectorAll('[data-flow-particle]')).toHaveLength(1);
});

it('freezes progress on pause and resumes without restarting the current step', () => {
  const view = render(<DiagramNode node={diagram} />);
  fireEvent.click(view.getByRole('button', { name: '播放' }));
  advance(1000);
  fireEvent.click(view.getByRole('button', { name: '暂停' }));
  const progress = view.getByRole('progressbar').getAttribute('aria-valuenow');
  advance(4000);
  expect(view.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(progress);
  fireEvent.click(view.getByRole('button', { name: '播放' }));
  advance(1600);
  expect(view.getByText('开始检查')).toBeTruthy();
});

it('pauses for manual navigation and stops after the last step, with replay restarting', () => {
  const view = render(<DiagramNode node={diagram} />);
  expect(view.getByRole('button', { name: '上一步' })).toBeDisabled();
  fireEvent.click(view.getByRole('button', { name: '下一步' }));
  expect(view.getByTestId('flow-player').getAttribute('data-playing')).toBe('false');
  fireEvent.click(view.getByRole('button', { name: '播放' }));
  advance(6000);
  expect(view.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  expect(view.getByTestId('flow-player').getAttribute('data-playing')).toBe('false');
  fireEvent.click(view.getByRole('button', { name: '重播' }));
  expect(view.getByText('收到请求')).toBeTruthy();
});

it('resets a changed script and leaves diagrams without steps on the legacy path', () => {
  const view = render(<DiagramNode node={diagram} />);
  fireEvent.click(view.getByRole('button', { name: '下一步' }));
  view.rerender(<DiagramNode node={{ ...diagram, steps: [diagram.steps![0]] }} />);
  expect(view.getByTestId('flow-player').getAttribute('data-step')).toBe('0');
  view.rerender(<DiagramNode node={{ ...diagram, steps: undefined }} />);
  expect(view.queryByTestId('flow-player')).toBeNull();
});

it('pauses when the document becomes hidden and releases frame requests on unmount', () => {
  const view = render(<DiagramNode node={diagram} />);
  fireEvent.click(view.getByRole('button', { name: '播放' }));
  advance(200);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(view.getByTestId('flow-player').getAttribute('data-playing')).toBe('false');
  hidden.mockRestore();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
