/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateNotificationState } from '@/renderer/components/settings/updateNotificationState';

const mocks = vi.hoisted(() => ({
  checkForUpdatesMock: vi.fn(),
  startDownloadMock: vi.fn(),
  quitAndInstallMock: vi.fn(),
  getReleaseHistoryMock: vi.fn(),
  openExternalUrlMock: vi.fn(),
  updateState: {
    visible: false,
    status: 'idle',
    autoUpdateAvailable: false,
    currentVersion: '3.1.2',
    autoUpdateInfo: null,
    updateInfo: null,
    releasePageUrl: '',
    errorMsg: '',
    downloadPath: '',
    activeTask: null,
    progress: { percent: 0, transferred: 0, total: 0, speed: '' },
    presentation: 'card',
    releaseNotesStatus: 'idle',
  } as unknown as UpdateNotificationState,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}));

vi.mock('@/common', () => ({
  ipcBridge: { update: { getReleaseHistory: { invoke: mocks.getReleaseHistoryMock } } },
}));

vi.mock('@/renderer/utils/platform', () => ({
  isElectronDesktop: () => true,
  openExternalUrl: mocks.openExternalUrlMock,
}));

vi.mock('@/renderer/components/Markdown', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/renderer/components/settings/SettingsModal/settingsViewContext', () => ({
  useSettingsViewMode: () => 'modal',
}));

vi.mock('@/renderer/components/settings/SettingsModal/contents/FeedbackReportModal', () => ({
  default: () => null,
}));

vi.mock('@/renderer/components/settings/useUpdateNotificationController', () => ({
  formatUpdateSize: (bytes: number) => `${bytes} B`,
  useUpdateNotificationController: () => ({
    state: mocks.updateState,
    versionLabel: mocks.updateState.updateInfo?.version ?? '',
    actions: {
      checkForUpdates: mocks.checkForUpdatesMock,
      startDownload: mocks.startDownloadMock,
      quitAndInstall: mocks.quitAndInstallMock,
    },
  }),
}));

import AboutModalContent from '@/renderer/components/settings/SettingsModal/contents/AboutModalContent';
import ReleaseHistoryModal from '@/renderer/components/settings/SettingsModal/contents/AboutModalContent/ReleaseHistoryModal';

describe('AboutModalContent update center', () => {
  beforeEach(() => {
    vi.stubGlobal('__APP_VERSION__', '3.1.2');
    mocks.updateState.status = 'idle';
    mocks.updateState.currentVersion = '3.1.2';
    mocks.updateState.updateInfo = null;
    mocks.updateState.autoUpdateInfo = null;
    mocks.updateState.releaseNotesStatus = 'idle';
    mocks.checkForUpdatesMock.mockReset();
    mocks.startDownloadMock.mockReset();
    mocks.quitAndInstallMock.mockReset();
    mocks.getReleaseHistoryMock.mockReset();
    mocks.getReleaseHistoryMock.mockResolvedValue({ success: true, data: { releases: [], hasMore: false } });
    mocks.openExternalUrlMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows the current version and a direct update-center check action', async () => {
    render(<AboutModalContent />);

    expect(screen.getByTestId('update-center')).toBeInTheDocument();
    expect(screen.getByText('update.currentVersion')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'settings.checkForUpdates' }));
    expect(mocks.checkForUpdatesMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('update.noReleaseNotes')).toBeInTheDocument();
  });

  it('shows release content and download action when an update is available', async () => {
    mocks.updateState.status = 'available';
    mocks.updateState.updateInfo = { version: '3.1.3', body: 'Important fixes' };
    mocks.updateState.releaseNotesStatus = 'loaded';

    render(<AboutModalContent />);

    expect(screen.getByText('Important fixes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'update.downloadButton' }));
    expect(mocks.startDownloadMock).toHaveBeenCalledTimes(1);
    await screen.findByText('update.noReleaseNotes');
  });

  it('shows download progress and keeps restart action visible after download', async () => {
    mocks.updateState.status = 'downloading';
    mocks.updateState.progress = { percent: 42, transferred: 42, total: 100, speed: '1 KB/s' };
    const { rerender } = render(<AboutModalContent />);

    expect(screen.getAllByText('42%').length).toBeGreaterThanOrEqual(2);

    mocks.updateState.status = 'downloaded';
    rerender(<AboutModalContent />);
    fireEvent.click(screen.getByRole('button', { name: 'update.restartNow' }));
    expect(mocks.quitAndInstallMock).toHaveBeenCalledTimes(1);
    await screen.findByText('update.noReleaseNotes');
  });

  it('shows installed-version notes before checking and when already up to date', async () => {
    mocks.getReleaseHistoryMock.mockResolvedValue({
      success: true,
      data: { releases: [{ version: '3.1.2', body: 'Current version changes' }], hasMore: false },
    });
    const { rerender } = render(<AboutModalContent />);
    expect(await screen.findByText('Current version changes')).toBeInTheDocument();
    expect(mocks.getReleaseHistoryMock).toHaveBeenCalledWith({ version: '3.1.2' });
    mocks.updateState.status = 'upToDate';
    rerender(<AboutModalContent />);
    expect(screen.getByText('update.upToDateTitle')).toBeInTheDocument();
    expect(screen.getByText('Current version changes')).toBeInTheDocument();
  });

  it('retries installed-version notes without restarting the update check', async () => {
    mocks.getReleaseHistoryMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      success: true,
      data: { releases: [{ version: '3.1.2', body: 'Recovered notes' }], hasMore: false },
    });
    render(<AboutModalContent />);
    await screen.findByText('update.currentNotesFailed');
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    expect(await screen.findByText('Recovered notes')).toBeInTheDocument();
    expect(mocks.checkForUpdatesMock).not.toHaveBeenCalled();
  });

  it('opens the internal release timeline and retains earlier entries when pagination retries', async () => {
    let secondPageAttempts = 0;
    mocks.getReleaseHistoryMock.mockImplementation(async (params) => {
      if (params.version) return { success: true, data: { releases: [], hasMore: false } };
      if (params.page === 2) {
        if (++secondPageAttempts === 1) return { success: false };
        return {
          success: true,
          data: {
            releases: [{ version: '3.1.2', body: 'Older changes', publishedAt: '2026-11-10T10:00:00.000Z' }],
            hasMore: false,
          },
        };
      }
      return {
        success: true,
        data: {
          releases: [{ version: '3.1.3', body: 'Newest changes', publishedAt: '2026-11-16T10:00:00.000Z' }],
          hasMore: true,
        },
      };
    });
    render(<AboutModalContent />);
    fireEvent.click(screen.getByRole('button', { name: 'settings.updateLog' }));
    await screen.findByText('Newest changes');
    fireEvent.click(screen.getByRole('button', { name: 'update.historyLoadMore' }));
    await screen.findByText('update.historyLoadFailed');
    expect(screen.getByText('Newest changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    await screen.findByText('Older changes');
    const timeline = within(screen.getByTestId('release-history'));
    expect(timeline.getByText('update.installedVersionLabel')).toBeInTheDocument();
    expect(timeline.queryByText('update.historyLoadMore')).not.toBeInTheDocument();
    expect(mocks.openExternalUrlMock).not.toHaveBeenCalled();
  });

  it('does not replace reopened history with a response from the closed dialog', async () => {
    let finishFirstRequest!: (value: unknown) => void;
    mocks.getReleaseHistoryMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirstRequest = resolve;
          })
      )
      .mockResolvedValueOnce({
        success: true,
        data: { releases: [{ version: '3.1.3', body: 'Fresh timeline' }], hasMore: false },
      });
    const props = { currentVersion: '3.1.2', onCancel: vi.fn() };
    const { rerender } = render(<ReleaseHistoryModal {...props} visible />);
    rerender(<ReleaseHistoryModal {...props} visible={false} />);
    rerender(<ReleaseHistoryModal {...props} visible />);
    await screen.findByText('Fresh timeline');
    await act(async () => {
      finishFirstRequest({
        success: true,
        data: { releases: [{ version: '3.1.1', body: 'Stale timeline' }], hasMore: false },
      });
    });
    await waitFor(() => expect(screen.queryByText('Stale timeline')).not.toBeInTheDocument());
    expect(screen.getByText('Fresh timeline')).toBeInTheDocument();
  });
});
