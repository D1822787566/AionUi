import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SWRConfig } from 'swr';
import PluginManagement from '@/renderer/pages/settings/ExtensionSettingsPage/PluginManagement';

const fixture = vi.hoisted(() => ({
  catalog: vi.fn(),
  install: vi.fn(),
  packages: vi.fn(),
  loaded: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@arco-design/web-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@arco-design/web-react')>()),
  Modal: { confirm: fixture.confirm, info: vi.fn() },
  Message: { success: vi.fn() },
}));
vi.mock('@/renderer/hooks/system/useExtensionSettingsTabs', () => ({ useExtensionSettingsTabs: () => [] }));
vi.mock('@/common/adapter/ipcBridge', () => ({
  extensions: {
    getLoadedExtensions: { invoke: fixture.loaded },
    stateChanged: { on: () => () => {} },
  },
}));
vi.mock('@/common/chat/interactive/api', () => ({
  interactiveApi: {
    packages: { invoke: fixture.packages },
    changed: { on: () => () => {} },
  },
}));
vi.mock('@/renderer/pages/settings/ExtensionSettingsPage/pluginCenterApi', () => ({
  pluginCenterApi: {
    catalog: { invoke: fixture.catalog },
    install: { invoke: fixture.install },
  },
}));
const item = {
  name: 'test-renderer',
  displayName: 'Renderer',
  description: 'Offline rendering',
  version: '1.0.0',
  sha256: 'a'.repeat(64),
  size: 1200,
  engine: null,
};
const local = {
  name: item.name,
  version: item.version,
  sha256: item.sha256,
  runnable: true,
  protocol: 'dsh-ui/1',
  error: null,
};
function mount() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <PluginManagement embedded />
      </MemoryRouter>
    </SWRConfig>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.catalog.mockResolvedValue({
    sourceUrl: 'http://localhost',
    catalog: { schemaVersion: 1, items: [item] },
    error: null,
  });
  fixture.loaded.mockResolvedValue([]);
  fixture.packages.mockResolvedValue([]);
  fixture.install.mockResolvedValue(local);
});
afterEach(cleanup);
describe('plugin discovery and explicit installation', () => {
  it('shows one page heading and switches catalog and installed content without another sync', async () => {
    fixture.loaded.mockResolvedValue([
      { name: 'local-only', display_name: 'Local plugin', enabled: false, version: '1.0.0', source: 'local' },
    ]);
    mount();
    await screen.findByText('Renderer');
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'settings.plugins.title' })).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'settings.plugins.catalogInstalled' }));
    expect(await screen.findByRole('switch')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'settings.plugins.catalogInstall' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'settings.plugins.catalogRefresh' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'settings.plugins.catalogTitle' }));
    expect(await screen.findByRole('button', { name: 'settings.plugins.catalogInstall' })).toBeTruthy();
    expect(fixture.catalog).toHaveBeenCalledTimes(1);
  });
  it('refreshes the catalog from the single page toolbar', async () => {
    mount();
    await screen.findByText('Renderer');
    fireEvent.click(screen.getByRole('button', { name: 'settings.plugins.catalogRefresh' }));
    await waitFor(() => expect(fixture.catalog).toHaveBeenCalledTimes(2));
  });
  it('loads the catalog without downloading or installing anything', async () => {
    mount();
    expect(await screen.findByText('Renderer')).toBeTruthy();
    expect(fixture.install).not.toHaveBeenCalled();
  });
  it('opens confirmation first and installs only when confirmed, then refreshes installed state', async () => {
    fixture.install.mockImplementation(async () => {
      fixture.packages.mockResolvedValue([local]);
      return local;
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'settings.plugins.catalogInstall' }));
    expect(fixture.install).not.toHaveBeenCalled();
    await act(async () => {
      await fixture.confirm.mock.calls[0][0].onOk();
    });
    await waitFor(() =>
      expect(fixture.install).toHaveBeenCalledWith({
        name: item.name,
        version: item.version,
        sha256: item.sha256,
        replace: false,
      })
    );
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'settings.plugins.catalogInstalled' }) as HTMLButtonElement).disabled
      ).toBe(true)
    );
  });
  it('makes replacement explicit and retains the old package after a failed install', async () => {
    fixture.packages.mockResolvedValue([{ ...local, version: '0.9.0', sha256: 'old' }]);
    fixture.install.mockRejectedValue(new Error('PLUGIN_DIGEST_MISMATCH'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'settings.plugins.catalogReplace' }));
    await act(async () => {
      await fixture.confirm.mock.calls[0][0].onOk();
    });
    await waitFor(() => expect(screen.getByText('PLUGIN_DIGEST_MISMATCH')).toBeTruthy());
    expect(fixture.install.mock.calls[0][0].replace).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'settings.plugins.catalogInstalled' }));
    expect(await screen.findByText('0.9.0', { exact: true })).toBeTruthy();
  });
  it('shows cached catalog with a warning and keeps local packages usable during sync failures', async () => {
    fixture.catalog.mockResolvedValue({
      sourceUrl: 'http://localhost',
      catalog: { schemaVersion: 1, items: [item] },
      error: 'PLUGIN_CONNECTION_FAILED',
    });
    mount();
    expect(await screen.findByText('settings.plugins.catalogFailed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'settings.plugins.catalogInstall' })).toBeTruthy();
  });
  it('shows a source configuration hint without trying to install', async () => {
    fixture.catalog.mockResolvedValue({ sourceUrl: null, catalog: null, error: 'PLUGIN_SOURCE_NOT_CONFIGURED' });
    mount();
    expect(await screen.findByText('settings.plugins.catalogConnect')).toBeTruthy();
    expect(fixture.install).not.toHaveBeenCalled();
  });
  it('keeps the previously synced catalog when a manual sync fails without starting installation', async () => {
    mount();
    await screen.findByText('Renderer');
    fixture.catalog.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'settings.plugins.catalogRefresh' }));
    expect(await screen.findByText('settings.plugins.catalogFailed')).toBeTruthy();
    expect(screen.getByText('Renderer')).toBeTruthy();
    expect(fixture.install).not.toHaveBeenCalled();
  });
});
