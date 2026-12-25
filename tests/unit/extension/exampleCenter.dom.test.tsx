import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExampleCenter from '@/renderer/pages/ExampleCenter';
const fixture = vi.hoisted(() => ({ invoke: vi.fn(), enabled: true, theme: 'light' as 'light' | 'dark' }));
vi.mock('@/renderer/pages/ExampleCenter/useExampleCenter', () => ({
  exampleCatalog: { invoke: fixture.invoke },
  useExampleCenterEnabled: () => fixture.enabled,
  resourceUrl: (_source: string, item: { resourceId: string }, action: string) =>
    `http://platform.test/${item.resourceId}/${action}`,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/hooks/context/ThemeContext', () => ({
  useThemeContext: () => ({ theme: fixture.theme ?? 'light' }),
}));
vi.mock('@icon-park/react', () => ({
  ArrowLeft: () => null,
  Refresh: () => null,
  Play: () => null,
  WebPage: () => null,
}));
const video = {
  id: 'v',
  topicId: 't',
  title: 'Published video',
  summary: 'Video summary',
  introduction: 'Video explanation',
  format: 'video',
  resourceId: 'video-resource',
  publishedRevision: 1,
  publishedAt: '',
};
const web = { ...video, id: 'w', title: 'Published webpage', format: 'web', resourceId: 'web-resource' };
const state = {
  sourceUrl: 'http://platform.test',
  catalog: {
    schemaVersion: 1,
    catalogRevision: 1,
    topics: [{ id: 't', name: 'Platform topic', description: 'Topic description', sortOrder: 0, revision: 1 }],
    items: [video, web],
  },
  lastUpdated: '2026-12-16T12:00:00Z',
  error: null,
};
beforeEach(() => {
  fixture.enabled = true;
  fixture.theme = 'light';
  fixture.invoke.mockReset().mockResolvedValue(state);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ document: '<p>Isolated teaching document</p>' }) })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe('example-center page state and resource lifecycle', () => {
  it('renders the platform topic and both published forms', async () => {
    render(<ExampleCenter />);
    await screen.findByText('Published video');
    expect(screen.getAllByText('Platform topic').length).toBeGreaterThan(0);
    expect(screen.getByText('Published webpage')).toBeDefined();
  });
  it('isolates teaching scripts and ignores error messages from unrelated windows', async () => {
    const { container } = render(<ExampleCenter />);
    fireEvent.click(await screen.findByText('settings.exampleCenter.browse'));
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
    const frame = container.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    fireEvent(
      window,
      new MessageEvent('message', { data: { type: 'example-center-error', stage: 'script' }, source: window })
    );
    expect(screen.queryByText('EXAMPLE_WEB_FAILED')).toBeNull();
    fireEvent(
      window,
      new MessageEvent('message', {
        data: { type: 'example-center-error', stage: 'script' },
        source: frame.contentWindow,
      })
    );
    expect(await screen.findByText('EXAMPLE_WEB_FAILED')).toBeDefined();
  });
  it('fills the web detail area and relays the active theme to the isolated document', async () => {
    const { container, rerender } = render(<ExampleCenter />);
    fireEvent.click(await screen.findByText('settings.exampleCenter.browse'));
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
    const root = container.querySelector('[data-example-detail="web"]');
    expect(root).toBeDefined();
    expect(root?.className).toContain('webDetailRoot');
    const frame = container.querySelector('iframe')!;
    const postMessage = vi.spyOn(frame.contentWindow!, 'postMessage');
    fireEvent.load(frame);
    expect(postMessage).toHaveBeenCalledWith(
      { type: 'example-center-theme', appearance: 'light', embedded: true },
      '*'
    );
    fixture.theme = 'dark';
    rerender(<ExampleCenter />);
    await waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(
        { type: 'example-center-theme', appearance: 'dark', embedded: true },
        '*'
      )
    );
    postMessage.mockRestore();
  });
  it('refreshes the catalog without replacing an active video', async () => {
    const { container } = render(<ExampleCenter />);
    fireEvent.click(await screen.findByText('settings.exampleCenter.watch'));
    await waitFor(() => expect(container.querySelector('video')).not.toBeNull());
    const player = container.querySelector('video');
    fireEvent.click(screen.getByText('settings.exampleCenter.refresh'));
    await waitFor(() => expect(fixture.invoke).toHaveBeenCalledTimes(3));
    expect(container.querySelector('video')).toBe(player);
    fireEvent.click(screen.getByText('settings.exampleCenter.back'));
    expect(container.querySelector('video')).toBeNull();
  });
  it('retains cached introductions on an offline response but never opens stale resources', async () => {
    fixture.invoke.mockResolvedValue({ ...state, error: 'EXAMPLE_CONNECTION_FAILED' });
    const { container } = render(<ExampleCenter />);
    fireEvent.click(await screen.findByText('settings.exampleCenter.browse'));
    await screen.findByText('EXAMPLE_CONNECTION_FAILED');
    expect(container.querySelector('iframe')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('shows disabled state without requesting the catalog', () => {
    fixture.enabled = false;
    render(<ExampleCenter />);
    expect(screen.getByText('settings.exampleCenter.disabled')).toBeDefined();
    expect(fixture.invoke).not.toHaveBeenCalled();
  });
});
