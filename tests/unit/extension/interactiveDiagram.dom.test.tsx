import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { GenuiBlock } from '../../../packages/interactive-answers/src/vendor/GenuiBlock';

import { setLocale } from '../../../packages/interactive-answers/src/vendor/i18n/runtime';
import { DiagramNode } from '../../../packages/interactive-answers/src/vendor/blocks/diagram';
import type { GenuiDiagram } from '../../../packages/interactive-answers/src/vendor/spec';
beforeEach(() => setLocale('zh'));
afterEach(() => setLocale('en'));

const KINDS = [
  'architecture',
  'it-state',
  'flowchart',
  'sequence',
  'state',
  'er',
  'timeline',
  'swimlane',
  'quadrant',
  'radar',
  'loop',
  'nested',
  'tree',
  'org-chart',
  'layers',
  'venn',
  'pyramid',
  'bar',
  'line',
  'gantt',
  'scatter',
  'high-level',
  'process',
  'medallion',
  'data-flow',
  'dp-integration',
  'dp-security-matrix',
] as const;

afterEach(cleanup);

it('renders every advertised diagram kind as an inline SVG', () => {
  for (const kind of KINDS) {
    const { container, unmount } = render(
      <GenuiBlock
        spec={{ items: [{ type: 'diagram', kind, nodes: [{ id: 'a', label: '开始' }] }] } as never}
        stateKey={`diagram-${kind}`}
        animateEntrance={false}
      />
    );
    const figure = container.querySelector('[data-genui-diagram]');
    expect(figure, kind).not.toBeNull();
    expect(figure?.querySelector('svg'), kind).not.toBeNull();
    unmount();
  }
});

it('renders sequence lifelines, entity fields and gantt bars with a replay control', () => {
  const spec = {
    items: [
      {
        type: 'diagram',
        kind: 'sequence',
        title: '时序',
        nodes: [
          { id: 'u', label: '用户' },
          { id: 'm', label: '模型' },
        ],
        edges: [{ from: 'u', to: 'm', label: '提问' }],
      },
      { type: 'divider' },
      {
        type: 'diagram',
        kind: 'er',
        title: '实体',
        nodes: [
          { id: 'a', label: 'orders', description: 'id PK; total' },
          { id: 'b', label: 'items', description: 'id PK; order_id FK' },
        ],
        edges: [{ from: 'a', to: 'b', label: '1:N' }],
      },
      { type: 'divider' },
      {
        type: 'diagram',
        kind: 'gantt',
        title: '排期',
        nodes: [
          { id: 'a', label: '解析', start: 0, end: 2 },
          { id: 'b', label: '生成', start: 2, end: 5 },
        ],
      },
    ],
  };
  const { container, getAllByText } = render(
    <GenuiBlock spec={spec as never} stateKey='diagram-special' animateEntrance={false} />
  );
  expect(container.textContent).toContain('提问');
  expect(container.textContent).toContain('order_id FK');
  expect(container.textContent).toContain('解析');
  const replay = getAllByText('重播');
  expect(replay.length).toBe(3);
  fireEvent.click(replay[0]);
  expect(container.querySelectorAll('[data-genui-diagram]').length).toBe(3);
});

it('keeps maximum graph nodes and stable local node details without a model action', () => {
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, label: `节点${i}`, description: `详情${i}` }));
  const { container, getByRole, getByText } = render(
    <DiagramNode node={{ type: 'diagram', kind: 'architecture', nodes }} />
  );
  expect(container.querySelectorAll('[role="button"]')).toHaveLength(12);
  fireEvent.click(getByRole('button', { name: '节点11' }));
  expect(getByText('详情11')).toBeTruthy();
});
it('updates between graph and specialised kinds without changing hook order', () => {
  const node: GenuiDiagram = { type: 'diagram', kind: 'architecture', nodes: [{ id: 'a', label: 'A' }] };
  const view = render(<DiagramNode node={node} />);
  view.rerender(<DiagramNode node={{ ...node, kind: 'sequence' }} />);
  view.rerender(<DiagramNode node={{ ...node, kind: 'flowchart' }} />);
  expect(view.container.querySelector('svg')).toBeTruthy();
});
it('replays by remounting animated shapes and keeps marker identifiers unique across diagrams', () => {
  const node: GenuiDiagram = {
    type: 'diagram',
    kind: 'sequence',
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
    edges: [{ from: 'a', to: 'b' }],
  };
  const { container, getAllByText } = render(
    <>
      <DiagramNode node={node} />
      <DiagramNode node={node} />
    </>
  );
  const ids = [...container.querySelectorAll('marker')].map((n) => n.id);
  expect(new Set(ids).size).toBe(ids.length);
  const before = container.querySelector('[data-node-id]');
  fireEvent.click(getAllByText('重播')[0]);
  expect(container.querySelector('[data-node-id]')).not.toBe(before);
});
it('lays out cyclic tree inputs without recursion or collapsed nodes', () => {
  const node: GenuiDiagram = {
    type: 'diagram',
    kind: 'tree',
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ],
  };
  const { container } = render(<DiagramNode node={node} />);
  const groups = [...container.querySelectorAll('[role="button"]')];
  const positions = groups.map((g) =>
    [g.querySelector('rect')?.getAttribute('x'), g.querySelector('rect')?.getAttribute('y')].join(',')
  );
  expect(new Set(positions).size).toBe(2);
});
