/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { CdnGenericProvider } from './cdnGenericProvider';
import type { CdnGenericProviderConfiguration } from './cdnGenericProvider';
import { DEFAULT_UPDATE_BASE_URL } from '@/common/config/updateSettings';

export const CDN_UPDATE_BASE_URL = DEFAULT_UPDATE_BASE_URL;

export type CdnFeedOptions = CdnGenericProviderConfiguration & {
  updateProvider: typeof CdnGenericProvider;
};

export function buildCdnFeedOptions(): CdnFeedOptions {
  return {
    provider: 'custom',
    url: CDN_UPDATE_BASE_URL,
    updateProvider: CdnGenericProvider,
  };
}

/** Return the project-managed source without consulting legacy settings or environment variables. */
export async function getConfiguredUpdateBaseUrl(): Promise<string> {
  return CDN_UPDATE_BASE_URL;
}

/** The built-in source is the explicit project-approved terminal report target. */
export async function getExplicitUpdateBaseUrl(): Promise<string | null> {
  return getConfiguredUpdateBaseUrl();
}
