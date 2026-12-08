import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import FileAttachButton from '@/renderer/components/media/FileAttachButton';
import { Menu } from '@arco-design/web-react';

const environment = vi.hoisted(() => ({ desktop: true }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/hooks/context/ConversationContext', () => ({
  useConversationContextSafe: () => ({ conversation_id: 'menu-test' }),
}));
vi.mock('@/renderer/components/chat/SendBox/Capabilities/directory', () => ({
  useCapabilityDirectory: () => ({
    commands: [
      { name: 'report', capability: { kind: 'skill', key: 'report' } },
      { name: 'server', capability: { kind: 'mcp', key: 'server' } },
    ],
    capabilities: { skill_ids: ['report'], mcp_ids: [], mcp_statuses: [] },
    refresh: vi.fn(),
    saved: vi.fn(),
  }),
}));
vi.mock('@/renderer/components/chat/SendBox/CapabilityPicker', () => ({
  default: () => <Menu.Item key='test-capability'>Test capability</Menu.Item>,
}));
vi.mock('@/renderer/services/FileService', () => ({ FileService: {} }));
vi.mock('@/renderer/utils/platform', () => ({ isElectronDesktop: () => environment.desktop }));
afterEach(cleanup);
beforeEach(() => {
  environment.desktop = true;
});
const Location = () => <div data-testid='location'>{useLocation().pathname}</div>;
const setup = async () => {
  const openFiles = vi.fn();
  render(
    <MemoryRouter>
      <FileAttachButton openFileSelector={openFiles} />
      <Location />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByTestId('aionrs-attach-folder-btn'));
  await screen.findByText(/settings.capabilitiesTab.skills/);
  return { openFiles };
};
describe('conversation native plus menu', () => {
  it('keeps the native dropdown open when a capability checkbox row is selected', async () => {
    await setup();
    fireEvent.mouseEnter(screen.getByText(/settings.capabilitiesTab.skills/).closest('.arco-dropdown-menu-pop')!);
    fireEvent.click(await screen.findByText('Test capability'));
    await waitFor(() => expect(screen.getByText(/settings.capabilitiesTab.skills/)).toBeVisible());
  });
  it('uses the creation-page menu order without separate management or global-settings items', async () => {
    await setup();
    const menu = screen.getByRole('menu');
    expect(menu.textContent).toMatch(/common.fileAttach.addFiles.*settings.capabilitiesTab.skills.*mcp.label/);
    expect(screen.queryByText('conversation.capabilities.manage')).not.toBeInTheDocument();
    expect(screen.queryByText('conversation.capabilities.message')).not.toBeInTheDocument();
    expect(screen.queryByText('conversation.mcp.openSettings')).not.toBeInTheDocument();
  });
  it('keeps the global configuration link inside the MCP submenu', async () => {
    await setup();
    const header = screen.getByText(/mcp.label/).closest('.arco-dropdown-menu-pop')!;
    fireEvent.mouseEnter(header);
    fireEvent.click(await screen.findByText('conversation.mcp.openSettings'));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/settings/tools'));
  });
  it('preserves local file selection independently of capability configuration', async () => {
    const { openFiles } = await setup();
    fireEvent.click(screen.getByText('common.fileAttach.addFiles'));
    expect(openFiles).toHaveBeenCalledOnce();
  });
  it('offers device upload only in WebUI', async () => {
    environment.desktop = false;
    await setup();
    expect(screen.getByText('common.fileAttach.myDevice')).toBeInTheDocument();
  });
});
