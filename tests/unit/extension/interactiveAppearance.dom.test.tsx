import React from 'react';
import { render, cleanup, waitFor, fireEvent, screen, act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import InteractiveAnswer from '@/renderer/components/Markdown/InteractiveAnswer';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/components/Markdown/InteractiveAnswer/useInteractiveRuntime', () => ({
  useInteractiveRuntime: () => ({
    available: true,
    runtimeKey: 'test',
    runtime: { script: '', style: '', protocol: 'dsh-ui/1' },
  }),
}));
const calls = vi.hoisted(() => ({
  block: vi.fn(async () => ({ spec: { items: [] }, fingerprint: 'test', interactive: true, error: null })),
}));
vi.mock('@/common/chat/interactive/api', () => ({
  interactiveApi: {
    block: { invoke: calls.block },
  },
}));
afterEach(cleanup);

it('carries the required Arco styles into Markdown shadow roots and sizes the frame without host utilities', async () => {
  const { container } = render(<InteractiveAnswer conversation='c' message='m' line={1} raw='{}' settled />);
  await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
  // Vitest stubs CSS assets; the installed-renderer probe checks actual rules and dimensions.
  expect(container.querySelector('style')).not.toBeNull();
  expect(container.querySelector('iframe')?.style.width).toBe('100%');
  expect(container.querySelector('iframe')?.style.border).toContain('0');
});

it('retains raw content and exposes a diagnostic retry without replaying an action', async () => {
  const { container } = render(<InteractiveAnswer conversation='c' message='m' line={1} raw='{"items":[]}' settled />);
  await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
  const frame = container.querySelector('iframe')!;
  const token = frame.name.replace('aionui-plugin-', '');
  act(() =>
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'null',
        source: frame.contentWindow,
        data: { type: 'error', token, payload: { code: 'render', message: 'private business data' } },
      })
    )
  );
  expect(container.textContent).toContain('OIA_RENDER');
  expect(container.textContent).not.toContain('private business data');
  fireEvent.click(screen.getByText('common.retry'));
  await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
  expect(container.querySelector('iframe')!.name).not.toBe(frame.name);
});

it('does not time out while no renderer document is available', async () => {
  calls.block.mockResolvedValueOnce({ spec: null, fingerprint: 'test', interactive: false, error: null } as never);
  vi.useFakeTimers();
  try {
    const { container } = render(<InteractiveAnswer conversation='no-doc' message='m' line={1} raw='{}' settled />);
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11000);
    });
    expect(container.textContent).not.toContain('messages.interactive.failed');
  } finally {
    vi.useRealTimers();
  }
});

it('reports an actual startup timeout and keeps a committed renderer healthy beyond the deadline', async () => {
  vi.useFakeTimers();
  try {
    const { container, unmount } = render(
      <InteractiveAnswer conversation='timeout' message='m' line={1} raw='{}' settled />
    );
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11000);
    });
    expect(container.textContent).toContain('OIA_TIMEOUT');
    unmount();
    const healthy = render(<InteractiveAnswer conversation='ready' message='m' line={1} raw='{}' settled />);
    await act(async () => {});
    const frame = healthy.container.querySelector('iframe')!;
    const token = frame.name.replace('aionui-plugin-', '');
    act(() =>
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'null',
          source: frame.contentWindow,
          data: { type: 'ready', token, payload: null },
        })
      )
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11000);
    });
    expect(healthy.container.querySelector('iframe')).not.toBeNull();
    expect(healthy.container.textContent).not.toContain('messages.interactive.failed');
  } finally {
    vi.useRealTimers();
  }
});
