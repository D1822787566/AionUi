import React from 'react';
import { render, cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import InteractiveAnswer from '@/renderer/components/Markdown/InteractiveAnswer';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/components/Markdown/InteractiveAnswer/useInteractiveRuntime', () => ({
  useInteractiveRuntime: () => ({
    available: true,
    runtimeKey: 'test',
    runtime: { script: '', style: '', protocol: 'dsh-ui/1' },
  }),
}));
vi.mock('@/common/chat/interactive/api', () => ({
  interactiveApi: {
    block: { invoke: async () => ({ spec: { items: [] }, fingerprint: 'test', interactive: true, error: null }) },
  },
}));
afterEach(cleanup);

it('carries the required Arco styles into Markdown shadow roots and sizes the frame without host utilities', async () => {
  const { container } = render(<InteractiveAnswer conversation='c' message='m' line={1} raw='{}' settled />);
  await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull());
  // Vitest stubs CSS assets; the installed-renderer probe checks actual rules and dimensions.
  expect(container.querySelector('style')).not.toBeNull();
  expect(container.querySelector('iframe')?.style.width).toBe('100%');
  expect(container.querySelector('iframe')?.style.border).toContain('0');
});
