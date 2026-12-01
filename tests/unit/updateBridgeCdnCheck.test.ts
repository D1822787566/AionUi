/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/common/platform/bridge', () => ({
  bridge: {
    buildProvider: vi.fn(() => {
      const handlerMap = new Map<string, Function>();
      return {
        provider: vi.fn((handler: Function) => {
          handlerMap.set('handler', handler);
          return vi.fn();
        }),
        invoke: vi.fn(),
        _getHandler: () => handlerMap.get('handler'),
      };
    }),
    buildEmitter: vi.fn(() => ({
      emit: vi.fn(),
      on: vi.fn(),
    })),
  },
}));

vi.mock('electron', () => ({
  app: {
    getVersion: vi.fn(() => '2.1.40'),
    getPath: vi.fn(() => '/test/path'),
    exit: vi.fn(),
    isPackaged: true,
  },
  autoUpdater: {
    on: vi.fn(),
    removeListener: vi.fn(),
  },
}));

vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: null,
    autoDownload: false,
    autoInstallOnAppQuit: true,
    allowPrerelease: false,
    allowDowngrade: false,
    setFeedURL: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
    checkForUpdatesAndNotify: vi.fn(),
  },
}));

vi.mock('electron-log', () => ({
  default: {
    transports: { file: { level: 'info' } },
    debug: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('@process/services/i18n', () => ({
  default: { t: (key: string) => key },
}));

// The fixtures below are mac-arm64 assets and both resolveCdnChannelFile and
// pickRecommendedAsset read the host platform/arch, so pin the runtime to keep
// results identical on every CI runner (linux/windows x64 would otherwise
// filter the assets out and pick no recommended asset).
import { afterAll, beforeAll } from 'vitest';

const realPlatform = process.platform;
const realArch = process.arch;
beforeAll(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  Object.defineProperty(process, 'arch', { value: 'arm64', configurable: true });
});
afterAll(() => {
  Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
  Object.defineProperty(process, 'arch', { value: realArch, configurable: true });
});

const CDN_YML = `version: 2.1.45
files:
  - url: AionUi-2.1.45-mac-arm64.zip
    size: 100
  - url: AionUi-2.1.45-mac-arm64.dmg
    size: 200
path: AionUi-2.1.45-mac-arm64.zip
releaseDate: '2026-07-31T14:45:19.381Z'
`;

const GITHUB_RELEASES = [
  {
    tag_name: 'v2.1.45',
    name: 'v2.1.45',
    body: 'changelog body',
    html_url: 'https://github.com/iOfficeAI/AionUi/releases/tag/v2.1.45',
    prerelease: false,
    draft: false,
    assets: [],
  },
];

const getUpdateBridge = async () => {
  vi.resetModules();
  const { initUpdateBridge } = await import('@process/bridge/updateBridge');
  const { ipcBridge } = await import('@/common');
  initUpdateBridge();
  return ipcBridge.update;
};

const getCheckHandler = async () => {
  const update = await getUpdateBridge();
  const lastCall = vi.mocked(update.check.provider).mock.calls.at(-1);
  if (!lastCall) throw new Error('update.check handler not registered');
  return lastCall[0];
};

const getHistoryHandler = async () => {
  const update = await getUpdateBridge();
  const lastCall = vi.mocked(update.getReleaseHistory.provider).mock.calls.at(-1);
  if (!lastCall) throw new Error('update.getReleaseHistory handler not registered');
  return lastCall[0];
};

type FetchScenario = {
  cdn?: () => Promise<Response> | Response;
  updateCenter?: (url: URL) => Promise<Response> | Response;
  history?: (url: URL) => Promise<Response> | Response;
  github?: (url: URL) => Promise<Response> | Response;
};

const stubFetch = (scenario: FetchScenario) => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (/\/latest(?:-[^/?]+)?\.yml(?:\?|$)/.test(url)) {
      if (!scenario.cdn) throw new Error('unexpected CDN request');
      return scenario.cdn();
    }
    if (url.includes('/api/update/check')) {
      if (!scenario.updateCenter) throw new Error('update center unreachable');
      return scenario.updateCenter(new URL(url));
    }
    if (url.includes('/api/update/releases')) {
      if (!scenario.history) throw new Error('release history unreachable');
      return scenario.history(new URL(url));
    }
    if (url.startsWith('https://api.github.com/')) {
      if (!scenario.github) throw new Error('github unreachable');
      return scenario.github(new URL(url));
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const ymlResponse = (body: string) => new Response(body, { status: 200 });
const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('update.check CDN-first', () => {
  const originalUpdateBaseUrl = process.env.AIONUI_UPDATE_BASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalUpdateBaseUrl === undefined) delete process.env.AIONUI_UPDATE_BASE_URL;
    else process.env.AIONUI_UPDATE_BASE_URL = originalUpdateBaseUrl;
  });

  it('reports an update from the CDN manifest and attaches GitHub notes', async () => {
    stubFetch({ cdn: () => ymlResponse(CDN_YML), github: () => jsonResponse(GITHUB_RELEASES) });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(true);
    expect(res.data?.updateAvailable).toBe(true);
    expect(res.data?.latest?.version).toBe('2.1.45');
    expect(res.data?.latest?.body).toBe('changelog body');
    expect(res.data?.latest?.htmlUrl).toBe('https://github.com/iOfficeAI/AionUi/releases/tag/v2.1.45');
    expect(res.data?.latest?.recommendedAsset?.url).toBe(
      'https://static.aionui.com/releases/2.1.45/AionUi-2.1.45-mac-arm64.dmg'
    );
  });

  it('succeeds without notes when GitHub is unreachable', async () => {
    stubFetch({ cdn: () => ymlResponse(CDN_YML) });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(true);
    expect(res.data?.updateAvailable).toBe(true);
    expect(res.data?.latest?.body).toBeUndefined();
    expect(res.data?.latest?.htmlUrl).toBe('');
    expect(res.data?.latest?.assets.length).toBeGreaterThan(0);
  });

  it('uses release notes from the internal update center', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    const fetchMock = stubFetch({
      cdn: () => ymlResponse(CDN_YML),
      updateCenter: (url) =>
        jsonResponse(
          url.searchParams.get('version') === '2.1.40'
            ? {
                updateAvailable: true,
                appVersion: '2.1.45',
                releaseNotes: '内网更新说明',
                publishedAt: '2026-07-31T14:45:19.381Z',
              }
            : { updateAvailable: false, currentVersion: url.searchParams.get('version') }
        ),
    });

    const handler = await getCheckHandler();
    const res = await handler({});

    expect(res.success).toBe(true);
    expect(res.data?.latest?.body).toBe('内网更新说明');
    expect(res.data?.latest?.publishedAt).toBe('2026-07-31T14:45:19.381Z');
    expect(fetchMock.mock.calls.some(([input]) => String(input).startsWith('https://api.github.com/'))).toBe(false);
  });

  it('rejects internal notes for a different target version during a publication change', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    stubFetch({
      cdn: () => ymlResponse(CDN_YML),
      updateCenter: () => jsonResponse({ appVersion: '2.1.46', releaseNotes: 'Wrong version notes' }),
    });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.data?.latest?.version).toBe('2.1.45');
    expect(res.data?.latest?.body).toBeUndefined();
  });

  it('ignores GitHub releases that do not match the CDN version', async () => {
    stubFetch({
      cdn: () => ymlResponse(CDN_YML),
      github: () => jsonResponse([{ ...GITHUB_RELEASES[0], tag_name: 'v9.9.9' }]),
    });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(true);
    expect(res.data?.latest?.body).toBeUndefined();
  });

  it('reports up-to-date when CDN version equals current version', async () => {
    stubFetch({
      cdn: () => ymlResponse(CDN_YML.replace(/2\.1\.45/g, '2.1.40')),
      github: () => jsonResponse([]),
    });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(true);
    expect(res.data?.updateAvailable).toBe(false);
  });

  it('fails the check when the CDN manifest request fails', async () => {
    stubFetch({ cdn: () => new Response('nope', { status: 502 }), github: () => jsonResponse(GITHUB_RELEASES) });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(false);
  });

  it('fails the check when the CDN manifest is malformed', async () => {
    stubFetch({ cdn: () => ymlResponse('not: [valid'), github: () => jsonResponse(GITHUB_RELEASES) });
    const handler = await getCheckHandler();
    const res = await handler({});
    expect(res.success).toBe(false);
  });

  it('queries the installed version independently of whether an update is available', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    const fetchMock = stubFetch({
      history: (url) => {
        expect(url.searchParams.get('version')).toBe('2.1.40');
        return jsonResponse({
          releases: [{ appVersion: '2.1.40', releaseNotes: 'Installed version notes', status: 'published' }],
          hasMore: false,
        });
      },
    });
    const handler = await getHistoryHandler();
    const res = await handler({ version: '2.1.40' });
    expect(res.data?.releases[0]?.body).toBe('Installed version notes');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('requests older history pages from the configured internal source', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    stubFetch({
      history: (url) => {
        expect(url.searchParams.get('offset')).toBe('20');
        expect(url.searchParams.has('version')).toBe(false);
        return jsonResponse({ releases: [], hasMore: false });
      },
    });
    const handler = await getHistoryHandler();
    expect((await handler({ page: 2 })).success).toBe(true);
  });

  it('reports a history failure instead of substituting public notes for an internal source', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    const fetchMock = stubFetch({ history: () => new Response('not supported', { status: 404 }) });
    const handler = await getHistoryHandler();
    expect((await handler({})).success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects mismatched versions and malformed history responses', async () => {
    process.env.AIONUI_UPDATE_BASE_URL = 'http://update-center.test/releases/aionui/stable';
    stubFetch({
      history: () =>
        jsonResponse({
          releases: [{ appVersion: '2.1.45', releaseNotes: 'Different version notes' }],
          hasMore: false,
        }),
    });
    const handler = await getHistoryHandler();
    expect((await handler({ version: '2.1.40' })).success).toBe(false);
    stubFetch({ history: () => jsonResponse({ releases: 'invalid', hasMore: false }) });
    expect((await handler({})).success).toBe(false);
  });

  it('looks up an exact public version by tag and excludes prerelease history', async () => {
    delete process.env.AIONUI_UPDATE_BASE_URL;
    const fetchMock = stubFetch({
      github: (url) =>
        url.pathname.includes('/tags/')
          ? jsonResponse({ ...GITHUB_RELEASES[0], tag_name: 'v2.1.40' })
          : jsonResponse([GITHUB_RELEASES[0], { ...GITHUB_RELEASES[0], tag_name: 'v2.1.46-beta.1', prerelease: true }]),
    });
    const handler = await getHistoryHandler();
    expect((await handler({ version: '2.1.40' })).data?.releases[0]?.version).toBe('2.1.40');
    expect(String(fetchMock.mock.calls[0][0])).toContain('/releases/tags/v2.1.40');
    expect((await handler({})).data?.releases.map((release) => release.version)).toEqual(['2.1.45']);
  });
});
