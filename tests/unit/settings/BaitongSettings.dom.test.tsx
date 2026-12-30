/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';

import type { BaitongStatus, BaitongCatalogStatus } from '@/common/types/baitong';
import type { IProvider } from '@/common/config/storage';
import { useModelProviderList } from '@/renderer/hooks/agent/useModelProviderList';
import { Message, Modal } from '@arco-design/web-react';

const {
  statusMock,
  logsMock,
  snippetMock,
  adapterActionMock,
  refreshMock,
  updateConfigMock,
  logoutMock,
  catalogMock,
  syncCatalogMock,
  createPersonalMock,
  updatePersonalMock,
  deletePersonalMock,
} = vi.hoisted(() => ({
  statusMock: vi.fn(),
  logsMock: vi.fn(),
  snippetMock: vi.fn(),
  adapterActionMock: vi.fn(),
  refreshMock: vi.fn(),
  updateConfigMock: vi.fn(),
  logoutMock: vi.fn(),
  catalogMock: vi.fn(),
  syncCatalogMock: vi.fn(),
  createPersonalMock: vi.fn(),
  updatePersonalMock: vi.fn(),
  deletePersonalMock: vi.fn(),
}));

vi.mock('@/common/adapter/ipcBridge', () => ({
  baitong: {
    catalog: { invoke: catalogMock },
    syncCatalog: { invoke: syncCatalogMock },
    createPersonalModel: { invoke: createPersonalMock },
    updatePersonalModel: { invoke: updatePersonalMock },
    deletePersonalModel: { invoke: deletePersonalMock },
    status: { invoke: statusMock },
    login: { invoke: vi.fn() },
    refreshSession: { invoke: refreshMock },
    logout: { invoke: logoutMock },
    updateConfig: { invoke: updateConfigMock },
    adapterAction: { invoke: adapterActionMock },
    logs: { invoke: logsMock },
    mcpSnippet: { invoke: snippetMock },
    writeOpencodeConfig: { invoke: vi.fn() },
    openOpencodeFolder: { invoke: vi.fn() },
  },
}));

vi.mock('@renderer/hooks/context/AuthContext', () => ({
  useAuth: () => ({ logout: logoutMock }),
}));

const navigateMock = vi.fn();
const listProvidersMock = vi.fn();
vi.mock('@/common', () => ({
  ipcBridge: { mode: { listProviders: { invoke: (...args: unknown[]) => listProvidersMock(...args) } } },
}));

vi.mock('@/renderer/hooks/agent/useGoogleAuthModels', () => ({
  useGoogleAuthModels: () => ({ isGoogleAuth: false }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}));

// A stable `t` matters: the page's `load` callback depends on it, and a new
// identity on every render would re-run the load effect forever.
const translateMock = (key: string) => key;
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translateMock }),
}));

vi.mock('@renderer/pages/settings/components/SettingsPageWrapper', () => ({
  default: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

vi.mock('@renderer/pages/settings/components/SettingsPageHeader', () => ({
  default: ({ title, description }: { title: string; description?: string }) => (
    <header>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  ),
}));

import BaitongSettings from '@/renderer/pages/settings/BaitongSettings';

// The full Vitest suite transforms many renderer modules concurrently on Windows;
// allow the catalog's initial asynchronous load to settle under that load.
configure({ asyncUtilTimeout: 10000 });

const makeStatus = (session: Partial<BaitongStatus['session']> = {}): BaitongStatus => ({
  adapter: {
    state: 'running',
    host: '127.0.0.1',
    port: 8102,
    bind_mode: 'local',
    display_host: 'localhost',
    managed: true,
    last_error: null,
  },
  session: {
    state: 'authenticated',
    account: 'baitong-user',
    cookie_state: 'valid',
    credential_state: 'ready',
    last_refresh_at: null,
    ...session,
  },
  enterprise: { state: 'deferred' },
  models: {
    items: ['Qwen3.5-35B-A3B'],
    default: 'Qwen3.5-35B-A3B',
    thinking: [],
    vision: { items: ['Qwen3.6-35B-A3B'], selected: 'Qwen3.6-35B-A3B' },
    vision_mcp_enabled: true,
  },
  config: {
    version: 3,
    last_applied_at: null,
    port: 8102,
    bind_mode: 'local',
    lan_host: '',
    log_call: true,
    log_interaction: false,
  },
});

const makeProvider = (models = ['Qwen3.5-35B-A3B']): IProvider => ({
  id: 'baitong-builtin',
  platform: 'baitong',
  name: 'Baitong',
  base_url: 'http://127.0.0.1:8102/v1',
  api_key: 'baitong-local-no-key',
  models,
});

const ModelList = () => {
  const { providers, getAvailableModels } = useModelProviderList();
  return <output data-testid='available-models'>{providers.flatMap(getAvailableModels).join(',')}</output>;
};

const renderSettings = (showModels = false) => {
  const cache = new Map();
  const view = render(
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>
      <BaitongSettings />
      {showModels && <ModelList />}
    </SWRConfig>
  );
  return { ...view, cache };
};

const makeCatalog = (
  models = ['Qwen3.5-35B-A3B'],
  extra: Partial<BaitongCatalogStatus> = {}
): BaitongCatalogStatus => ({
  source: 'http://172.80.123.90:8080/api/model-catalog',
  phase: 'ready',
  fetchedCatalogRevision: 1,
  appliedCatalogRevision: 1,
  desiredRevision: 1,
  appliedRevision: 1,
  personalRevision: 1,
  hasPending: false,
  activeTasks: 0,
  lastCheckedAt: null,
  lastAppliedAt: null,
  errorCode: null,
  failureStage: null,
  personal: models.map((modelId) => ({
    id: modelId,
    modelId,
    displayName: '',
    kind: 'chat',
    thinking: false,
    description: '',
  })),
  effective: models.map((modelId) => ({
    modelId,
    displayName: '',
    kind: 'chat',
    thinking: false,
    description: '',
    source: 'personal',
    personalId: modelId,
  })),
  ...extra,
});
const addModelAndSave = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'settings.baitong.catalog.add' }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'settings.baitong.catalog.modelId' }), {
    target: { value: name },
  });
  fireEvent.click(document.querySelector('.arco-modal-footer .arco-btn-primary')!);
};
const changeLogAndSave = async () => {
  fireEvent.click(await screen.findByLabelText(/settings.baitong.advanced.logCall/));
  fireEvent.click(screen.getByRole('button', { name: 'settings.baitong.advanced.save' }));
};

describe('BaitongSettings', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
      }))
    );
    // Arco's Message renders through a legacy ReactDOM path that does not
    // exist under React 19, so every toast has to be intercepted.
    vi.spyOn(Message, 'success').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'error').mockImplementation(() => undefined as never);
    vi.spyOn(Message, 'warning').mockImplementation(() => undefined as never);
    statusMock.mockResolvedValue(makeStatus());
    catalogMock.mockResolvedValue(makeCatalog());
    listProvidersMock.mockResolvedValue([makeProvider()]);
    snippetMock.mockResolvedValue({ snippet: '{"mcp":{}}' });
    logsMock.mockResolvedValue({
      path: 'logs/2026-04-30.jsonl',
      entries: [
        {
          ts: '2026-04-30T06:15:26',
          model: 'Qwen3.5-35B-A3B',
          msg_count: 1,
          tools: true,
          status: 200,
          duration_s: 0.4,
          content_len: 12,
        },
        {
          ts: '2026-04-30T06:15:27',
          model: 'Qwen3.5-35B-A3B',
          msg_count: 2,
          tools: false,
          status: 500,
          duration_s: 1.2,
          content_len: 0,
          error: 'boom',
        },
      ],
    });
  });

  it('renders the adapter, session and deferred enterprise states separately', async () => {
    renderSettings();

    // The test renders without an i18n provider, so `t()` echoes the key; the
    // assertion is about which state card uses which key.
    await waitFor(() => expect(screen.getByText('settings.baitong.status.account')).toBeInTheDocument());
    expect(screen.getByText('settings.baitong.status.adapter')).toBeInTheDocument();
    expect(screen.getByText('settings.baitong.status.session')).toBeInTheDocument();
    expect(screen.getByText('settings.baitong.status.enterprise')).toBeInTheDocument();
    expect(screen.getByText('settings.baitong.status.enterpriseDeferred')).toBeInTheDocument();
  });

  it('shows the connection URL derived from the adapter status', async () => {
    renderSettings();

    await waitFor(() => expect(screen.getByDisplayValue('http://localhost:8102/v1')).toBeInTheDocument());
  });

  it('renders call-log entries with the adapter field names instead of empty rows', async () => {
    renderSettings();

    await waitFor(() => expect(screen.getByText(/HTTP 500/)).toBeInTheDocument());
    expect(screen.getByText(/1 msg/)).toBeInTheDocument();
    expect(screen.getByText(/0.4s/)).toBeInTheDocument();
    expect(screen.getByText(/12 chars/)).toBeInTheDocument();
    expect(screen.getByText(/boom/)).toBeInTheDocument();
  });

  it('offers a cookie refresh banner when the cookie expired', async () => {
    statusMock.mockResolvedValue(makeStatus({ cookie_state: 'expired' }));

    renderSettings();

    // Banner + session line both use the same key, so two nodes are expected.
    await waitFor(() => expect(screen.getAllByText('settings.baitong.status.cookieExpired')).toHaveLength(2));
  });

  it('explains a failed password decryption and offers a fresh sign-in', async () => {
    statusMock.mockResolvedValue(makeStatus({ credential_state: 'decrypt_failed' }));

    renderSettings();

    await waitFor(() =>
      expect(screen.getByText('settings.baitong.status.credentialDecryptFailed')).toBeInTheDocument()
    );
    expect(screen.getByText('settings.baitong.status.signInAgain')).toBeInTheDocument();
  });

  it('surfaces the last adapter error without hiding the page', async () => {
    statusMock.mockResolvedValue({
      ...makeStatus(),
      adapter: {
        state: 'unavailable',
        host: '127.0.0.1',
        port: 8102,
        bind_mode: 'local',
        display_host: 'localhost',
        managed: true,
        last_error: 'python missing',
      },
    });

    renderSettings();

    await waitFor(() => expect(screen.getByText('settings.baitong.status.unavailable')).toBeInTheDocument());
    expect(screen.getByText('settings.baitong.status.lastError')).toBeInTheDocument();
  });

  it('writes personal thinking=false through the personal API and preserves failed editor input', async () => {
    updatePersonalMock.mockRejectedValue(new Error('write failed'));
    renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'common.edit' }));
    const thinking = await screen.findByRole('switch', { name: 'settings.baitong.catalog.thinking' });
    fireEvent.click(thinking);
    fireEvent.click(thinking);
    fireEvent.change(screen.getByRole('textbox', { name: 'settings.baitong.catalog.name' }), {
      target: { value: 'Personal label' },
    });
    fireEvent.click(document.querySelector('.arco-modal-footer .arco-btn-primary')!);
    await screen.findByText('settings.baitong.catalog.saveFailed');
    expect(updatePersonalMock).toHaveBeenCalledWith(
      expect.objectContaining({ thinking: false, displayName: 'Personal label', expectedPersonalRevision: 1 })
    );
    expect(screen.getByDisplayValue('Personal label')).toBeInTheDocument();
    expect(updateConfigMock).not.toHaveBeenCalled();
  });

  it('reports a successful connection save when the response omits errors and never submits model arrays', async () => {
    updateConfigMock.mockResolvedValue({ version: 4, applied: true, restarted: true, state: makeStatus() });
    renderSettings();
    await changeLogAndSave();
    await waitFor(() => expect(Message.success).toHaveBeenCalledWith('settings.baitong.toast.restarted'));
    expect(updateConfigMock.mock.calls[0][0]).not.toHaveProperty('models');
    expect(updateConfigMock.mock.calls[0][0]).not.toHaveProperty('thinking_models');
  });

  it.each([true, false])('refreshes provider cache after personal save with mounted selector=%s', async (mounted) => {
    const models = ['Qwen3.5-35B-A3B', 'New-Model'];
    createPersonalMock.mockImplementation(async () => {
      listProvidersMock.mockResolvedValue([makeProvider(models)]);
      const next = makeStatus();
      next.models.items = models;
      statusMock.mockResolvedValue(next);
      return makeCatalog(models, { appliedRevision: 2, desiredRevision: 2, personalRevision: 2 });
    });
    const { cache } = renderSettings(mounted);
    await addModelAndSave('New-Model');
    await waitFor(() => expect(cache.get('providers')?.data?.[0].models).toEqual(models));
    if (mounted) {
      // The mounted consumer must remain present while the shared cache refreshes;
      // the cache assertion above is the deterministic source-of-truth check.
      expect(screen.getByTestId('available-models')).toBeInTheDocument();
    }
    expect(updateConfigMock).not.toHaveBeenCalled();
  });

  it('keeps applied models selectable while a fetched catalog waits for active tasks', async () => {
    syncCatalogMock.mockResolvedValue(
      makeCatalog(undefined, {
        phase: 'pending',
        fetchedCatalogRevision: 2,
        desiredRevision: 2,
        hasPending: true,
        activeTasks: 2,
      })
    );
    renderSettings(true);
    await screen.findByTestId('available-models');
    fireEvent.click(await screen.findByRole('button', { name: 'settings.baitong.catalog.sync' }));
    await screen.findByText('settings.baitong.catalog.pending');
    expect(screen.getByTestId('available-models')).toHaveTextContent('Qwen3.5-35B-A3B');
    expect(screen.getByText(/settings.baitong.catalog.fetched v2/)).toBeInTheDocument();
  });

  it('never exposes a prepared provider row as selectable before the applied catalog commits', async () => {
    syncCatalogMock.mockImplementation(async () => {
      listProvidersMock.mockResolvedValue([makeProvider(['Unconfirmed-Candidate'])]);
      return makeCatalog(undefined, {
        phase: 'failed',
        hasPending: true,
        desiredRevision: 2,
        failureStage: 'apply',
        errorCode: 'BAITONG_CATALOG_RECOVERY_REQUIRED',
      });
    });
    const { cache } = renderSettings(true);
    await waitFor(() => expect(screen.getByTestId('available-models')).toHaveTextContent('Qwen3.5-35B-A3B'));
    fireEvent.click(await screen.findByRole('button', { name: 'settings.baitong.catalog.sync' }));
    await waitFor(() => expect(cache.get('providers')?.data?.[0].models).toEqual(['Unconfirmed-Candidate']));
    expect(screen.getByTestId('available-models')).toHaveTextContent('Qwen3.5-35B-A3B');
    expect(screen.getByTestId('available-models')).not.toHaveTextContent('Unconfirmed-Candidate');
  });

  it('deleting a personal override explains fallback and updates the shared model cache', async () => {
    catalogMock.mockResolvedValue(
      makeCatalog(undefined, { effective: [{ ...makeCatalog().effective[0], source: 'both' }] })
    );
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({}) as never);
    deletePersonalMock.mockImplementation(async () => {
      listProvidersMock.mockResolvedValue([makeProvider()]);
      return makeCatalog(undefined, {
        personal: [],
        effective: [{ ...makeCatalog().effective[0], source: 'public', personalId: null }],
        appliedRevision: 2,
      });
    });
    renderSettings(true);
    fireEvent.click(await screen.findByRole('button', { name: 'common.delete' }));
    expect(confirm.mock.calls[0][0].content).toBe('settings.baitong.catalog.deleteFallback');
    await (
      await import('@testing-library/react')
    ).act(async () => {
      await confirm.mock.calls[0][0].onOk?.();
    });
    await screen.findByText('settings.baitong.catalog.readonly');
    expect(deletePersonalMock).toHaveBeenCalledWith({ id: 'Qwen3.5-35B-A3B', expectedPersonalRevision: 1 });
  });

  it('keeps models and editor input when personal saving fails', async () => {
    createPersonalMock.mockRejectedValue(new Error('storage failed'));
    renderSettings(true);
    await addModelAndSave('Unsaved-Model');
    await screen.findByText('settings.baitong.catalog.saveFailed');
    expect(screen.getByDisplayValue('Unsaved-Model')).toBeInTheDocument();
    expect(screen.getByTestId('available-models')).not.toHaveTextContent('Unsaved-Model');
  });

  it('reports provider refresh failure separately after an applied personal save', async () => {
    createPersonalMock.mockImplementation(async () => {
      listProvidersMock.mockRejectedValue(new Error('provider query failed'));
      return makeCatalog(['Qwen3.5-35B-A3B', 'New-Model'], { appliedRevision: 2 });
    });
    renderSettings();
    await screen.findByRole('button', { name: 'settings.baitong.catalog.add' });
    await addModelAndSave('New-Model');
    await waitFor(() => expect(Message.warning).toHaveBeenCalledWith('settings.baitong.errors.providerRefresh'));
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'settings.baitong.catalog.modelId' })).not.toBeInTheDocument()
    );
    expect(Message.error).not.toHaveBeenCalled();
  });

  it('shows a failed sync without removing the applied personal list', async () => {
    syncCatalogMock.mockRejectedValue(new Error('offline'));
    renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'settings.baitong.catalog.sync' }));
    await waitFor(() => expect(Message.error).toHaveBeenCalledWith('settings.baitong.catalog.syncFailed'));
    expect(screen.getByText('Qwen3.5-35B-A3B', { selector: '.text-12px' })).toBeInTheDocument();
  });
});
