import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import SiderFooter from '@/renderer/components/layout/Sider/SiderFooter';
import type { SiderTooltipProps } from '@/renderer/utils/ui/siderTooltip';

const fixture = vi.hoisted(() => ({ enabled: true }));
vi.mock('@/renderer/pages/ExampleCenter/useExampleCenter', () => ({
  useExampleCenterEnabled: () => fixture.enabled,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@icon-park/react', () => ({
  Book: (props: { fill?: string }) => <svg data-testid='example-icon' fill={props.fill} />,
  ArrowCircleLeft: () => null,
  CloseOne: () => null,
  Moon: () => null,
  SettingTwo: () => null,
  SunOne: () => null,
}));

const tooltip: SiderTooltipProps = { disabled: true };
function Location() {
  return <output data-testid='location'>{useLocation().pathname}</output>;
}
function setup(props: Partial<React.ComponentProps<typeof SiderFooter>> = {}, route = '/guid') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <SiderFooter
        isMobile={false}
        isSettings={false}
        theme='dark'
        siderTooltipProps={tooltip}
        onSettingsClick={vi.fn()}
        onThemeToggle={vi.fn()}
        {...props}
      />
      <Location />
    </MemoryRouter>
  );
}
beforeEach(() => {
  fixture.enabled = true;
});
afterEach(cleanup);

describe('example-center footer navigation', () => {
  it('places exactly one example entry in the footer before Settings', () => {
    const { container } = setup();
    const entry = screen.getByRole('button', { name: 'settings.exampleCenter.title' });
    const settings = screen.getByText('common.settings');
    expect(entry.closest('.sider-footer')).not.toBeNull();
    expect(entry.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll('button[aria-label="settings.exampleCenter.title"]')).toHaveLength(1);
  });
  it('uses the theme foreground for the icon instead of IconPark default fill', () => {
    setup();
    expect(screen.getByTestId('example-icon').getAttribute('fill')).toBe('currentColor');
  });
  it('keeps the name accessible but hides its visual label when collapsed', () => {
    setup({ collapsed: true });
    const entry = screen.getByRole('button', { name: 'settings.exampleCenter.title' });
    expect(entry.textContent).toBe('');
    expect(screen.getByTestId('example-icon')).toBeDefined();
  });
  it('navigates to the existing page and calls the mobile close callback once', () => {
    const onExampleSelect = vi.fn();
    setup({ isMobile: true, onExampleSelect });
    fireEvent.click(screen.getByRole('button', { name: 'settings.exampleCenter.title' }));
    expect(screen.getByTestId('location').textContent).toBe('/example-center');
    expect(onExampleSelect).toHaveBeenCalledTimes(1);
  });
  it('marks the current example page without marking unrelated routes', () => {
    setup({}, '/example-center');
    expect(screen.getByRole('button', { name: 'settings.exampleCenter.title' }).getAttribute('aria-current')).toBe(
      'page'
    );
  });
  it('hides the footer entry when the plugin is disabled without hiding Settings', () => {
    fixture.enabled = false;
    setup();
    expect(screen.queryByRole('button', { name: 'settings.exampleCenter.title' })).toBeNull();
    expect(screen.getByText('common.settings')).toBeDefined();
  });
  it('preserves the Settings/back action and leaves the example accessible in Settings', () => {
    const onSettingsClick = vi.fn();
    setup({ isSettings: true, onSettingsClick }, '/settings/model');
    fireEvent.click(screen.getByText('common.back'));
    expect(onSettingsClick).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'settings.exampleCenter.title' }).getAttribute('aria-current')
    ).toBeNull();
  });
});
