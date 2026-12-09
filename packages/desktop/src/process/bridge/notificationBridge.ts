/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * System Notification Module
 *
 * Provides showNotification() for direct use in main process,
 * and registers an IPC provider so renderer can invoke it cross-process.
 */

import { getPlatformServices } from '@/common/platform';
import { ipcBridge } from '@/common';
import { electronNativeImage, electronNotification } from '@/common/electronSafe';
import { ProcessConfig } from '@process/utils/initStorage';
import type { BrowserWindow, NativeImage } from 'electron';
import path from 'path';
import fs from 'fs';

// Main window reference, used to gate on focus and to focus + navigate on click.
let mainWindowRef: BrowserWindow | null = null;
let completionBadgeImage: NativeImage | null = null;
let completionBadgeDescription = '';

const applyCompletionBadge = (): void => {
  if (process.platform !== 'win32' || !mainWindowRef || mainWindowRef.isDestroyed()) return;
  try {
    mainWindowRef.setOverlayIcon(completionBadgeImage, completionBadgeDescription);
  } catch (error) {
    console.error('[Notification] Failed to update completion badge:', error);
  }
};

/** Accept only a small local PNG and a finite conversation count from the renderer. */
export const setCompletionBadge = ({
  count,
  icon,
  description,
}: {
  count: number;
  icon: string | null;
  description: string;
}): void => {
  if (!Number.isSafeInteger(count) || count < 0 || typeof description !== 'string' || description.length > 512) {
    throw new Error('Invalid completion badge');
  }
  if (process.platform !== 'win32' || !electronNativeImage) return;
  let image: NativeImage | null = null;
  if (count > 0) {
    if (typeof icon !== 'string' || icon.length > 32768 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(icon)) {
      throw new Error('Invalid completion badge PNG');
    }
    const png = Buffer.from(icon.slice('data:image/png;base64,'.length), 'base64');
    if (
      png.length < 24 ||
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.toString('ascii', 12, 16) !== 'IHDR' ||
      png.readUInt32BE(16) !== 32 ||
      png.readUInt32BE(20) !== 32
    ) {
      throw new Error('Invalid completion badge dimensions');
    }
    image = electronNativeImage.createFromDataURL(icon);
    const size = image.getSize();
    if (image.isEmpty() || size.width !== 32 || size.height !== 32) {
      throw new Error('Invalid completion badge dimensions');
    }
  }
  completionBadgeImage = image;
  completionBadgeDescription = count > 0 ? description : '';
  applyCompletionBadge();
};

export const setNotificationMainWindow = (win: BrowserWindow): void => {
  mainWindowRef = win;
  applyCompletionBadge();
};

/**
 * Get app icon path for notifications
 */
const getNotificationIcon = (): string | undefined => {
  try {
    const resourcesPath = getPlatformServices().paths.isPackaged()
      ? process.resourcesPath
      : path.join(process.cwd(), 'resources');
    const iconPath = path.join(resourcesPath, 'app.png');
    if (fs.existsSync(iconPath)) {
      return iconPath;
    }
  } catch {
    // Ignore icon error, notification will still show
  }
  return undefined;
};

/**
 * Show a system notification.
 * Can be called directly from main process or via IPC from renderer.
 *
 * Skips when `system.notificationEnabled` is off, or when the main window is
 * already focused (no nagging). When a real Electron notification is available,
 * clicking it focuses the main window and emits `notification.clicked` so the
 * renderer can navigate to the originating conversation.
 *
 * In non-Electron mode this falls back to the platform service, which is a no-op.
 */
export async function showNotification({
  title,
  body,
  conversation_id,
}: {
  title: string;
  body: string;
  conversation_id?: string;
}): Promise<void> {
  // Check if notification is enabled
  const notificationEnabled = await ProcessConfig.get('system.notificationEnabled');
  if (notificationEnabled === false) {
    console.log('[Notification] Skipped: notifications are disabled in settings');
    return;
  }

  // Do not notify while the user is already looking at the app.
  if (mainWindowRef && !mainWindowRef.isDestroyed() && mainWindowRef.isFocused()) {
    console.log('[Notification] Skipped: main window is focused');
    return;
  }

  const iconPath = getNotificationIcon();

  // Prefer a real Electron notification so the click can focus + navigate.
  if (electronNotification) {
    try {
      const notification = new electronNotification({ title, body, ...(iconPath ? { icon: iconPath } : {}) });
      notification.on('click', () => {
        const win = mainWindowRef;
        if (win && !win.isDestroyed()) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
        ipcBridge.notification.clicked.emit({ conversation_id });
      });
      notification.show();
      console.log(`[Notification] show() called (isSupported=${electronNotification.isSupported()})`);
    } catch (error) {
      console.error('[Notification] Error creating notification:', error);
    }
    return;
  }

  // Non-Electron fallback (no-op in node mode).
  try {
    getPlatformServices().notification.send({ title, body, icon: iconPath });
  } catch (error) {
    console.error('[Notification] Error creating notification:', error);
  }
}

/**
 * Register IPC provider so renderer can trigger notifications cross-process.
 */
export function initNotificationBridge(): void {
  ipcBridge.notification.setCompletionBadge.provider(setCompletionBadge);
  ipcBridge.notification.show.provider(async (options) => {
    await showNotification(options);
  });
}
