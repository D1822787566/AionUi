import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCompletionBadgeIcon } from '@/renderer/hooks/system/notification/completionBadgeIcon';

afterEach(() => vi.restoreAllMocks());

describe('completion badge PNG', () => {
  it.each([0, -1, 0.5, NaN, Infinity])('does not render an invalid or empty count %s', (count) => {
    expect(createCompletionBadgeIcon(count)).toBeNull();
  });

  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
    [125, '99+'],
  ])('renders %s as %s at 32px', (count, label) => {
    const context = { beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillText: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    expect(createCompletionBadgeIcon(count as number)).toBe('data:image/png;base64,AAAA');
    expect(context.fillText).toHaveBeenCalledWith(label, 16, 17);
    expect(toDataURL.mock.instances[0]).toMatchObject({ width: 32, height: 32 });
  });

  it('does not send a broken image when Canvas is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(createCompletionBadgeIcon(1)).toBeNull();
  });
});
