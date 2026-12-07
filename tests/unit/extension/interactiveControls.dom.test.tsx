import React from 'react';
import { render, fireEvent, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GenuiBlock } from '../../../packages/interactive-answers/src/vendor/GenuiBlock';

afterEach(cleanup);
it('selects an option without a native label forwarding a second click to the hidden input', async () => {
  const onStateChange = vi.fn();
  const { container } = render(
    <GenuiBlock
      spec={{ items: [{ type: 'select', id: 'sort', label: '排序列', options: ['名称', '金额'], selected: 1 }] }}
      initialState={{ fields: { sort: '金额' } }}
      onStateChange={onStateChange}
      stateKey='select-regression'
      animateEntrance={false}
    />
  );
  expect(container.querySelector('.field')?.tagName).toBe('DIV');
  fireEvent.click(container.querySelector('.arco-select')!);
  fireEvent.click(await screen.findByRole('option', { name: '名称' }));
  await waitFor(() =>
    expect(onStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ fields: { sort: '名称' } }))
  );
});
