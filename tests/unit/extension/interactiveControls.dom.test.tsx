import React from 'react';
import { render, fireEvent, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GenuiBlock } from '../../../packages/interactive-answers/src/vendor/GenuiBlock';

afterEach(cleanup);
it('keeps both table titles and every cell in a mixed answer', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          { type: 'stat', label: 'Total', value: '12' },
          { type: 'chart', kind: 'bars', data: [{ label: 'A', value: 3 }] },
          { type: 'table', title: '出货状态分布', columns: ['状态', '单数'], rows: [['已出货', 7]] },
          { type: 'table', title: '退货状态分布', columns: ['状态', '单数'], rows: [['全部退货', 5]] },
        ],
      }}
      stateKey='titled-tables'
      animateEntrance={false}
    />
  );
  expect([...container.querySelectorAll('.column > .arco-typography')].map((node) => node.textContent)).toEqual([
    '出货状态分布',
    '退货状态分布',
  ]);
  expect([...container.querySelectorAll('tbody td')].map((node) => node.textContent)).toEqual([
    '已出货',
    '7',
    '全部退货',
    '5',
  ]);
  expect(container.querySelectorAll('.stat, .chart')).toHaveLength(2);
});

it('renders an untitled legacy table without an empty title', () => {
  const { container } = render(
    <GenuiBlock spec={{ items: [{ type: 'table', columns: ['A'], rows: [[0]] }] }} animateEntrance={false} />
  );
  expect(container.querySelector('.column > .arco-typography')).toBeNull();
  expect(container.querySelector('tbody td')?.textContent).toBe('0');
});

it('renders a table title as literal text rather than HTML', () => {
  const title = '<img src="https://example.invalid/x" onerror="alert(1)">';
  const { container } = render(
    <GenuiBlock spec={{ items: [{ type: 'table', title, columns: ['A'], rows: [] }] }} animateEntrance={false} />
  );
  expect(container.querySelector('.column > .arco-typography')?.textContent).toBe(title);
  expect(container.querySelector('img, script')).toBeNull();
});

it('keeps local filtering and numeric sorting when a table has a title', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          { type: 'input', id: 'query', label: 'Find', inputType: 'text', value: 'Keep' },
          { type: 'select', id: 'sort', label: 'Sort', options: ['Name', 'Count'], selected: 1 },
          {
            type: 'table',
            title: 'Report',
            columns: ['Name', 'Count'],
            rows: [
              ['Keep B', 10],
              ['Drop', 1],
              ['Keep A', 2],
            ],
            filter: 'query',
            sortField: 'sort',
          },
        ],
      }}
      initialState={{ fields: { query: 'Keep', sort: 'Count' } }}
      animateEntrance={false}
    />
  );
  expect(container.querySelector('.column > .arco-typography')?.textContent).toBe('Report');
  expect([...container.querySelectorAll('tbody td')].map((node) => node.textContent)).toEqual([
    'Keep A',
    '2',
    'Keep B',
    '10',
  ]);
});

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

it('keeps every long bar label next to its value without writing long labels into an SVG axis', () => {
  const data = Array.from({ length: 10 }, (_, i) => ({ label: `第${i + 1}家超长中文客户名称与业务部门`, value: i }));
  const { container } = render(
    <GenuiBlock spec={{ items: [{ type: 'chart', kind: 'bars', data }] }} stateKey='bars' animateEntrance={false} />
  );
  expect([...container.querySelectorAll('.chart-bar-label')].map((node) => node.textContent)).toEqual(
    data.map((d) => d.label)
  );
  expect([...container.querySelectorAll('.chart-number')].map((node) => node.textContent)).toEqual(
    data.map((d) => String(d.value))
  );
  expect(container.querySelector('svg text')).toBeNull();
});

it('uses the same color mapping for each donut segment and its named numeric legend, beyond six items', () => {
  const data = Array.from({ length: 9 }, (_, i) => ({ label: `分类${i + 1}`, value: i + 1 }));
  const { container } = render(
    <GenuiBlock spec={{ items: [{ type: 'chart', kind: 'donut', data }] }} stateKey='donut' animateEntrance={false} />
  );
  const segments = [...container.querySelectorAll<SVGCircleElement>('circle[data-item]')];
  const rows = [...container.querySelectorAll('.chart-legend-item')];
  expect(rows.map((row) => row.querySelector('.chart-legend-label')?.textContent)).toEqual(data.map((d) => d.label));
  expect(rows.map((row) => row.querySelector<HTMLElement>('.chart-legend-swatch')?.getAttribute('style'))).toEqual(
    segments.map((segment) => `background-color: ${segment.getAttribute('stroke')};`)
  );
  expect(new Set(segments.map((segment) => segment.getAttribute('stroke'))).size).toBe(9);
});

it('shows zero-total donut data without invalid fractions and preserves every zero value', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          {
            type: 'chart',
            kind: 'donut',
            data: [
              { label: '零 A', value: 0 },
              { label: '零 B', value: 0 },
            ],
          },
        ],
      }}
      stateKey='zero'
      animateEntrance={false}
    />
  );
  expect([...container.querySelectorAll('.chart-percent')].map((node) => node.textContent)).toEqual(['0%', '0%']);
  expect(container.querySelector('.chart-ring-track')).not.toBeNull();
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('keeps signed bars on opposite sides of the same zero baseline', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          {
            type: 'chart',
            kind: 'bars',
            data: [
              { label: '负数', value: -4 },
              { label: '正数', value: 2 },
            ],
          },
        ],
      }}
      stateKey='signed'
      animateEntrance={false}
    />
  );
  const fills = [...container.querySelectorAll<HTMLElement>('.chart-bar-fill')];
  expect(fills.map((node) => [node.style.left, node.style.width])).toEqual([
    ['0%', '50%'],
    ['50%', '25%'],
  ]);
  expect([...container.querySelectorAll<HTMLElement>('.chart-bar-zero')].map((node) => node.style.left)).toEqual([
    '50%',
    '50%',
  ]);
});

it('uses short numbered line ticks with complete corresponding names and preserves signed points inside the plot', () => {
  const data = [
    { label: '超长的客户分类名称一', value: -4 },
    { label: '超长的客户分类名称二', value: 2 },
  ];
  const { container } = render(
    <GenuiBlock spec={{ items: [{ type: 'chart', kind: 'line', data }] }} stateKey='line' animateEntrance={false} />
  );
  expect([...container.querySelectorAll('svg text')].map((node) => node.textContent)).toEqual(['1', '2']);
  expect([...container.querySelectorAll('.chart-line-values span')].map((node) => node.textContent)).toEqual(
    data.map((d) => d.label)
  );
  expect(container.querySelector('polyline')?.getAttribute('points')).toBe('20,120 380,25');
});

it('renders empty chart collections without invalid coordinates', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          { type: 'chart', kind: 'bars', data: [] },
          { type: 'chart', kind: 'donut', data: [] },
          { type: 'chart', kind: 'line', data: [] },
        ],
      }}
      stateKey='empty-charts'
      animateEntrance={false}
    />
  );
  expect(container.querySelectorAll('.chart')).toHaveLength(3);
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('normalizes very large finite chart values before summing percentages or finding line coordinates', () => {
  const { container } = render(
    <GenuiBlock
      spec={{
        items: [
          {
            type: 'chart',
            kind: 'donut',
            data: [
              { label: 'A', value: 1e308 },
              { label: 'B', value: 1e308 },
            ],
          },
          {
            type: 'chart',
            kind: 'line',
            data: [
              { label: '负', value: -1e308 },
              { label: '正', value: 1e308 },
            ],
          },
        ],
      }}
      stateKey='large-values'
      animateEntrance={false}
    />
  );
  expect([...container.querySelectorAll('.chart-percent')].map((node) => node.textContent)).toEqual(['50%', '50%']);
  expect(container.querySelector('polyline')?.getAttribute('points')).toBe('20,120 380,25');
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});
