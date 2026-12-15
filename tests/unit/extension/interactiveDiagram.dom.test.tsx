import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GenuiBlock } from '../../../packages/interactive-answers/src/vendor/GenuiBlock';

import { setLocale } from '../../../packages/interactive-answers/src/vendor/i18n/runtime';
import { DiagramNode } from '../../../packages/interactive-answers/src/vendor/blocks/diagram';
import type { GenuiDiagram } from '../../../packages/interactive-answers/src/vendor/spec';
import { entityFields, layoutEntities } from '../../../packages/interactive-answers/src/vendor/blocks/diagram/erLayout';
import { GenuiActionContext } from '../../../packages/interactive-answers/src/vendor/action-context';
import type { Box } from '../../../packages/interactive-answers/src/vendor/blocks/diagram/geometry';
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

const erSample = (): GenuiDiagram => ({
  type: 'diagram',
  kind: 'er',
  title: '关系总览',
  nodes: Array.from({ length: 12 }, (_, i) => ({
    id: `table${i}`,
    label: `数据表 ${i}`,
    sub: `DATABASE_TABLE_${i}`,
    description: `PK:ID_${i}; FK:PARENT_ID; NAME:完整中文名称; VALUE:数值; STATUS:状态; EXTRA:扩展字段; AUDIT:审计字段; LAST:第八个字段`,
    x: 40 + (i % 4) * 320,
    y: 60 + Math.floor(i / 4) * 220,
  })),
  edges: Array.from({ length: 13 }, (_, i) => ({
    from: `table${i % 12}`,
    to: `table${(i + 1) % 12}`,
    label: `RELATION_${i} (1:N)`,
    kind: i > 7 ? 'dashed' : 'solid',
  })),
  zones: [
    { label: '业务一', x: 0, y: 0, w: 630, h: 260 },
    { label: '业务二', x: 640, y: 0, w: 630, h: 260 },
    { label: '业务三', x: 0, y: 270, w: 1270, h: 500 },
  ],
});

it('renders all thirteen ER relationships and preserves dashed references', () => {
  const { container } = render(<DiagramNode node={erSample()} />);
  expect(container.querySelectorAll('[data-er-edge]')).toHaveLength(13);
  expect(container.querySelectorAll('[data-er-edge][stroke-dasharray="5 4"]')).toHaveLength(5);
  expect(container.querySelectorAll('[data-er-zone]')).toHaveLength(3);
});

it('opens every supplied field on keyboard selection without inventing a key', () => {
  const sample = erSample();
  sample.nodes[0].description = 'NAME:名称; LAST:完整字段';
  const { getByRole } = render(<DiagramNode node={sample} />);
  fireEvent.keyDown(getByRole('button', { name: '数据表 0' }), { key: 'Enter' });
  const details = getByRole('region', { name: '实体详情' });
  expect(details.textContent).toContain('LAST:完整字段');
  expect(details.textContent).not.toContain('PK:');
});

it('keeps the eighth ER field in details and in the all-fields diagram', () => {
  const { container, getByRole } = render(<DiagramNode node={erSample()} />);
  fireEvent.click(getByRole('button', { name: '数据表 0' }));
  expect(getByRole('region', { name: '实体详情' }).textContent).toContain('LAST:第八个字段');
  fireEvent.click(getByRole('button', { name: '全部字段' }));
  const texts = [...container.querySelectorAll('svg [data-node-id="table0"] text')]
    .map((element) => element.textContent)
    .join('');
  expect(texts).toContain('LAST:第八个字段');
  expect(entityFields(erSample().nodes[0])).toHaveLength(8);
});

it('keeps ER selection and view state local across zoom and expansion', () => {
  const action = vi.fn();
  const { getByRole, container } = render(
    <GenuiActionContext.Provider value={action}>
      <DiagramNode node={erSample()} />
    </GenuiActionContext.Provider>
  );
  fireEvent.click(getByRole('button', { name: '数据表 0' }));
  fireEvent.click(getByRole('button', { name: '放大', exact: true }));
  fireEvent.click(getByRole('button', { name: '放大查看' }));
  expect(getByRole('region', { name: '实体详情' }).textContent).toContain('LAST:第八个字段');
  expect(container.querySelector('[aria-label="实体关系画布"]')?.getAttribute('style')).toContain('720px');
  expect(action).not.toHaveBeenCalled();
});

it('does not leave selected ER details visible after a different message replaces the spec', () => {
  const view = render(<DiagramNode node={erSample()} />);
  fireEvent.click(view.getByRole('button', { name: '数据表 0' }));
  view.rerender(<DiagramNode node={{ type: 'diagram', kind: 'er', nodes: [{ id: 'table0', label: '其他表' }] }} />);
  expect(view.queryByRole('region', { name: '实体详情' })).toBeNull();
});

const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

it('uses valid ER coordinates while keeping every domain and label outside cards', () => {
  const layout = layoutEntities(erSample(), false, 1100);
  const boxes = layout.cards.map((card) => card.box);
  expect(layout.authored).toBe(true);
  expect(layout.connections.every((edge) => !edge.label || boxes.every((box) => !hit(edge.label!.box, box)))).toBe(
    true
  );
  expect(
    layout.connections.every(
      (edge, i) =>
        !edge.label ||
        layout.connections.slice(i + 1).every((other) => !other.label || !hit(edge.label!.box, other.label.box))
    )
  ).toBe(true);
});

it('falls back from overlapping coordinates without overlapping cards at narrow width', () => {
  const sample = erSample();
  sample.nodes.forEach((node) => {
    node.x = 0;
    node.y = 0;
  });
  const layout = layoutEntities(sample, true, 390);
  const ordered = layout.cards.toSorted((a, b) => a.box.y - b.box.y);
  expect(layout.authored).toBe(false);
  expect(new Set(layout.cards.map((card) => card.box.x)).size).toBe(1);
  expect(ordered.slice(1).every((card, i) => card.box.y > ordered[i].box.y + ordered[i].box.h)).toBe(true);
});

it('retains all sixteen ER edges including a self reference and missing coordinates', () => {
  const sample = erSample();
  sample.nodes.forEach((node) => {
    delete node.x;
    delete node.y;
  });
  sample.edges!.push(
    { from: 'table0', to: 'table0', label: 'SELF' },
    { from: 'table1', to: 'table0' },
    { from: 'table2', to: 'table0' }
  );
  const layout = layoutEntities(sample, false, 1000);
  expect(layout.connections).toHaveLength(16);
  expect(layout.connections.every((edge) => edge.path && !edge.path.includes('NaN'))).toBe(true);
});
