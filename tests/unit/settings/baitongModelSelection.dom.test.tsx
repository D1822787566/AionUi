import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IProvider } from '@/common/config/storage';
import { useGuidModelSelection } from '@/renderer/pages/guid/hooks/useGuidModelSelection';

const state = vi.hoisted(() => ({ providers: [] as IProvider[] }));
vi.mock('@/renderer/hooks/agent/useModelProviderList', () => ({
  useProvidersQuery: () => ({ data: state.providers }),
}));
vi.mock('@/renderer/hooks/agent/useGoogleAuthModels', () => ({ useGoogleAuthModels: () => ({ isGoogleAuth: false }) }));
const provider = (id: string, models: string[]): IProvider => ({
  id,
  platform: id === 'baitong-builtin' ? 'baitong' : 'openai',
  name: id,
  models,
  base_url: '',
  api_key: '',
});

describe('Baitong model references', () => {
  beforeEach(() => {
    state.providers = [provider('baitong-builtin', ['A', 'B'])];
  });
  it('retains the withdrawn reference until the user explicitly selects another model', async () => {
    const { result, rerender } = renderHook(() => useGuidModelSelection());
    await waitFor(() => expect(result.current.current_model?.use_model).toBe('A'));
    state.providers = [provider('baitong-builtin', ['B']), provider('other', ['C'])];
    rerender();
    await act(async () => {});
    expect(result.current.current_model?.use_model).toBe('A');
    await act(async () => {
      await result.current.setCurrentModel({ ...state.providers[0], use_model: 'B' });
    });
    expect(result.current.current_model?.use_model).toBe('B');
  });
  it('does not auto-select another provider for an unavailable assistant default', async () => {
    const { result, rerender } = renderHook(() => useGuidModelSelection());
    await waitFor(() => expect(result.current.current_model?.use_model).toBe('A'));
    await act(async () => {
      await result.current.setCurrentModel({ ...state.providers[0], id: '', use_model: 'missing-default' });
    });
    state.providers = [provider('other', ['C'])];
    rerender();
    await act(async () => {});
    expect(result.current.current_model?.use_model).toBe('missing-default');
  });
  it('uses the display name without changing the actual request ID', async () => {
    const { result } = renderHook(() => useGuidModelSelection());
    await waitFor(() => expect(result.current.current_model?.use_model).toBe('A'));
    const p = { ...state.providers[0], model_settings: { A: { display_name: '管理员名称' } } };
    expect(result.current.formatGeminiModelLabel(p, 'A')).toBe('管理员名称');
    expect(result.current.current_model?.use_model).toBe('A');
  });
});
