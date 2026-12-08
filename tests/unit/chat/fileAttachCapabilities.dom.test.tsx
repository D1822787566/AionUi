import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import FileAttachButton from '@/renderer/components/media/FileAttachButton';
import { emitter } from '@/renderer/utils/emitter';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/hooks/context/ConversationContext', () => ({
  useConversationContextSafe: () => ({ conversation_id: 'menu-test' }),
}));
vi.mock('@/renderer/components/chat/SendBox/Capabilities/directory', () => ({
  useCapabilityDirectory: () => ({ commands: [], capabilities: {}, refresh: vi.fn(), saved: vi.fn() }),
}));
vi.mock('@/renderer/components/chat/SendBox/CapabilityPicker', () => ({ default: () => null }));
vi.mock('@/renderer/services/FileService', () => ({ FileService: {} }));
vi.mock('@/renderer/utils/platform', () => ({ isElectronDesktop: () => true }));
vi.mock('@arco-design/web-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@arco-design/web-react')>()),
  Trigger: ({ children, popup }: { children: React.ReactNode; popup: () => React.ReactNode }) => (
    <>
      {children}
      {popup()}
    </>
  ),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('conversation plus menu', () => {
  it('keeps Skill/MCP and management but removes the redundant message-specific button', () => {
    render(
      <MemoryRouter>
        <FileAttachButton openFileSelector={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.queryByRole('button', { name: 'conversation.capabilities.message' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skill' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'MCP' })).toBeInTheDocument();
  });
  it('still opens session management for the current conversation', () => {
    const emit = vi.spyOn(emitter, 'emit');
    render(
      <MemoryRouter>
        <FileAttachButton openFileSelector={vi.fn()} />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'conversation.capabilities.manage' }));
    expect(emit).toHaveBeenCalledWith('sendbox.capabilities.open', 'session', 'menu-test');
  });
});
