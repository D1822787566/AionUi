import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FontFamilySelect from '@renderer/components/settings/SettingsModal/contents/AppearanceModalContent/FontFamilySelect';

const fontQuery = vi.hoisted(() => ({ fonts: [] as string[], status: 'ready', load: vi.fn() }));

vi.mock('@renderer/hooks/ui/font/useSystemFonts', () => ({ default: () => fontQuery }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  cleanup();
  fontQuery.fonts = [];
  fontQuery.status = 'ready';
});

describe('bundled interface font selection', () => {
  it('offers the bundled font when the system font list is empty', async () => {
    const onChange = vi.fn();
    render(createElement(FontFamilySelect, { value: '', onChange }));
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('Noto Sans SC'));
    expect(onChange).toHaveBeenCalledWith('Noto Sans SC');
  });

  it('keeps the bundled font selectable after system font enumeration fails', async () => {
    fontQuery.status = 'error';
    render(createElement(FontFamilySelect, { value: '', onChange: vi.fn() }));
    fireEvent.click(screen.getByRole('combobox'));
    expect(await screen.findByText('Noto Sans SC')).toBeVisible();
  });

  it('deduplicates an installed copy while retaining other font choices', async () => {
    fontQuery.fonts = ['Noto Sans SC', 'Arial'];
    render(createElement(FontFamilySelect, { value: '', onChange: vi.fn() }));
    fireEvent.click(screen.getByRole('combobox'));
    expect(await screen.findAllByText('Noto Sans SC')).toHaveLength(1);
    expect(screen.getByText('Arial')).toBeVisible();
  });
});
