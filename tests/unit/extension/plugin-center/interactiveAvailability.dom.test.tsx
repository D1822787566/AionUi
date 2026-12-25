import React from 'react';
import { render, fireEvent, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SWRConfig } from 'swr';
import PluginManagement from '@/renderer/pages/settings/ExtensionSettingsPage/PluginManagement';
import { useInteractiveRuntime } from '@/renderer/components/Markdown/InteractiveAnswer/useInteractiveRuntime';
import { INTERACTIVE_AVAILABILITY_KEY } from '@/common/chat/interactive/types';

const fixture = vi.hoisted(() => ({ enabled: true }));
vi.mock('@arco-design/web-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@arco-design/web-react')>()),
  Message: { success: vi.fn() },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/hooks/system/useExtensionSettingsTabs', () => ({ useExtensionSettingsTabs: () => [] }));
vi.mock('@/common/adapter/ipcBridge', () => ({
  extensions: {
    getLoadedExtensions: {
      invoke: async () => [
        { name: 'interactive-answers', enabled: fixture.enabled, version: '1.0.0', source: 'local' },
      ],
    },
    stateChanged: { on: () => () => {} },
    disableExtension: {
      invoke: async () => {
        fixture.enabled = false;
      },
    },
    enableExtension: {
      invoke: async () => {
        fixture.enabled = true;
      },
    },
  },
}));
vi.mock('@/common/chat/interactive/api', () => ({
  interactiveApi: {
    packages: {
      invoke: async () => [{ name: 'interactive-answers', runnable: true, sha256: 'hash', version: '1.0.0' }],
    },
    changed: { on: () => () => {} },
    runtime: { invoke: async () => ({ script: '', style: '', protocol: 'dsh-ui/1' }) },
  },
}));
afterEach(cleanup);
function RuntimeProbe() {
  const { available } = useInteractiveRuntime();
  return <p data-testid='availability'>{String(available)}</p>;
}
it('invalidates an unmounted runtime cache when management changes the plugin without an event subscriber', async () => {
  fixture.enabled = true;
  const cache = new Map([[INTERACTIVE_AVAILABILITY_KEY, { data: 'previous-hash' }]]);
  const view = (management: boolean) => (
    <SWRConfig value={{ provider: () => cache }}>
      <MemoryRouter>{management ? <PluginManagement embedded /> : <RuntimeProbe />}</MemoryRouter>
    </SWRConfig>
  );
  const { rerender } = render(view(true));
  fireEvent.click(screen.getByRole('tab', { name: 'settings.plugins.catalogInstalled' }));
  fireEvent.click(await screen.findByRole('switch'));
  await waitFor(() => expect(fixture.enabled).toBe(false));
  await waitFor(() => expect(cache.get(INTERACTIVE_AVAILABILITY_KEY)?.data).toBeNull());
  rerender(view(false));
  expect(screen.getByTestId('availability').textContent).toBe('false');
  rerender(view(true));
  fireEvent.click(screen.getByRole('tab', { name: 'settings.plugins.catalogInstalled' }));
  fireEvent.click(await screen.findByRole('switch'));
  await waitFor(() => expect(fixture.enabled).toBe(true));
  rerender(view(false));
  await waitFor(() => expect(screen.getByTestId('availability').textContent).toBe('true'));
});
