/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** Render locally at 2x the native overlay size so Windows can downsample cleanly. */
export const createCompletionBadgeIcon = (count: number): string | null => {
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const colors = getComputedStyle(document.documentElement);
  context.fillStyle = colors.getPropertyValue('--color-primary').trim() || 'Highlight';
  context.beginPath();
  context.arc(16, 16, 16, 0, Math.PI * 2);
  context.fill();
  const label = count > 99 ? '99+' : String(count);
  context.fillStyle = 'HighlightText';
  context.font = `bold ${label.length > 2 ? 13 : 20}px "Segoe UI", sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, 16, 17);
  return canvas.toDataURL('image/png');
};
