/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PanelRoute from '@/renderer/components/layout/Router';
import { LayoutContext } from '@/renderer/hooks/context/LayoutContext';
import AgentSettings from '@/renderer/pages/settings/AgentSettings';
import SettingsSider from '@/renderer/pages/settings/components/SettingsSider';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

vi.mock('@/renderer/hooks/system/useExtensionSettingsTabs', () => ({
  useExtensionSettingsTabs: () => [],
}));

vi.mock('@/renderer/hooks/system/useExtI18n', () => ({
  useExtI18n: () => ({ resolveExtTabName: vi.fn() }),
}));

vi.mock('@/renderer/pages/settings/AgentSettings/LocalAgents', () => ({
  default: () => <div>Local agent list</div>,
}));

vi.mock('@/renderer/hooks/context/AuthContext', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: 'test-user' } }),
}));

vi.mock('@/renderer/hooks/system/useCrossSessionRateLimitNotice', () => ({
  useCrossSessionRateLimitNotice: vi.fn(),
}));

vi.mock('@/renderer/components/chat/SendBox/PromptTemplates', () => ({
  PromptTemplatesProvider: ({ children }: React.PropsWithChildren) => children,
}));

vi.mock('@/renderer/components/chat/SendBox/PromptTemplates/Library', () => ({
  default: () => <div>Prompt template settings page</div>,
}));

describe('settings navigation', () => {
  it.each([
    { name: 'desktop layout', isMobile: false },
    { name: 'narrow layout', isMobile: true },
  ])('opens agent settings and can reach prompt templates in the $name', ({ isMobile }) => {
    render(
      <MemoryRouter initialEntries={['/settings/agent']}>
        <LayoutContext.Provider value={{ isMobile, siderCollapsed: false, setSiderCollapsed: vi.fn() }}>
          {!isMobile && <SettingsSider />}
          <Routes>
            <Route path='/settings/agent' element={<AgentSettings />} />
            <Route path='/settings/prompt-templates' element={<div>Prompt template library</div>} />
          </Routes>
        </LayoutContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText('Local agent list')).toBeInTheDocument();
    fireEvent.click(screen.getByText('conversation.promptTemplates.title'));
    expect(screen.getByText('Prompt template library')).toBeInTheDocument();
  });

  it('redirects the previous prompt templates route into settings', async () => {
    const originalHash = window.location.hash;
    window.history.replaceState(null, '', '#/prompt-templates');
    try {
      render(<PanelRoute layout={<Outlet />} />);
      expect(await screen.findByText('Prompt template settings page')).toBeInTheDocument();
      expect(window.location.hash).toBe('#/settings/prompt-templates');
    } finally {
      window.history.replaceState(null, '', originalHash || '#/');
    }
  });
});
