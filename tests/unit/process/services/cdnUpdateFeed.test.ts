/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateInfo } from 'electron-updater';
import type { AppUpdater } from 'electron-updater/out/AppUpdater';
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider';
import { CdnGenericProvider } from '@/process/services/cdnGenericProvider';
import {
  buildCdnFeedOptions,
  getConfiguredUpdateBaseUrl,
  getExplicitUpdateBaseUrl,
} from '@/process/services/updateFeed';
import { httpRequest } from '@/common/adapter/httpBridge';

vi.mock('@/common/adapter/httpBridge', () => ({ httpRequest: vi.fn() }));

const FIXED_SOURCE = 'http://172.80.123.90:8080/releases/aionui/stable';

const makeRuntimeOptions = (): ProviderRuntimeOptions => ({
  isUseMultipleRangeRequest: true,
  platform: 'darwin',
  executor: {
    request: vi.fn(),
  } as unknown as ProviderRuntimeOptions['executor'],
});

describe('project-managed update source', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('uses the fixed source for the electron-updater provider', () => {
    expect(buildCdnFeedOptions()).toMatchObject({
      provider: 'custom',
      url: FIXED_SOURCE,
      updateProvider: CdnGenericProvider,
    });
  });

  it.each(['http://other-host:8080/releases/aionui/beta', 'not a URL'])(
    'ignores environment overrides: %s',
    async (override) => {
      vi.stubEnv('AIONUI_UPDATE_BASE_URL', override);
      expect(buildCdnFeedOptions().url).toBe(FIXED_SOURCE);
      await expect(getConfiguredUpdateBaseUrl()).resolves.toBe(FIXED_SOURCE);
      await expect(getExplicitUpdateBaseUrl()).resolves.toBe(FIXED_SOURCE);
    }
  );

  it.each(['legacy', 'unavailable'])(
    'ignores %s persisted settings for updates and terminal reports',
    async (state) => {
      vi.stubGlobal('__backendPort', 12345);
      if (state === 'legacy') {
        vi.mocked(httpRequest).mockResolvedValue({ 'update.baseUrl': 'http://old-host:8080/releases/aionui/beta' });
      } else {
        vi.mocked(httpRequest).mockRejectedValue(new Error('backend unavailable'));
      }
      await expect(getConfiguredUpdateBaseUrl()).resolves.toBe(FIXED_SOURCE);
      await expect(getExplicitUpdateBaseUrl()).resolves.toBe(FIXED_SOURCE);
      expect(httpRequest).not.toHaveBeenCalled();
    }
  );
});

describe('CdnGenericProvider', () => {
  it('resolves relative update files under the version directory', () => {
    const provider = new CdnGenericProvider(
      {
        provider: 'custom',
        url: FIXED_SOURCE,
      },
      {} as AppUpdater,
      makeRuntimeOptions()
    );

    const files = provider.resolveFiles({
      version: '2.1.14',
      files: [
        {
          url: 'AionUi-2.1.14-mac-arm64.dmg',
          sha512: 'sha512-value',
        },
      ],
      path: 'AionUi-2.1.14-mac-arm64.dmg',
      sha512: 'sha512-value',
      releaseDate: '2026-06-08T00:00:00.000Z',
    } satisfies UpdateInfo);

    expect(files[0]?.url.href).toBe(`${FIXED_SOURCE}/2.1.14/AionUi-2.1.14-mac-arm64.dmg`);
  });
});
