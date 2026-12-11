/** AionUi's offline dispatcher for the retained upstream GenuiBlock state/computed shell. */
import React from 'react';
import {
  Card,
  Typography,
  Tag,
  Divider,
  Progress,
  Table,
  Input,
  InputNumber,
  Select,
  Checkbox,
  Radio,
  Slider,
  Button,
} from '@arco-design/web-react';
import { GENUI_CHECKBOX_VALUE, type GenuiNode } from '../spec.ts';
import type { AnswersState, GenuiBlockProps } from './state.ts';
import { DiagramNode } from './diagram/index.tsx';
import type { GenuiDiagram } from '../spec.ts';

type Node = GenuiNode & Record<string, unknown>;
const display = (v: unknown): string =>
  typeof v === 'object' && v !== null && 'display' in v
    ? String(v.display)
    : typeof v === 'object' && v !== null && 'formatted' in v
      ? String(v.formatted)
      : String(v ?? '');
const chartColor = (index: number): string =>
  index < 6
    ? `var(--chart-${index})`
    : `hsl(calc(var(--chart-hue-start) + ${index} * var(--chart-hue-step)) var(--chart-saturation) var(--chart-lightness))`;

function Chart({ node }: { node: Node }) {
  const data = node.data as Array<{ label: string; value: number }>;
  const max = Math.max(0, ...data.map((d) => Math.abs(Number(d.value)))) || 1;
  if (node.kind === 'donut') {
    // Scale before summing so finite large inputs cannot overflow the total.
    const total = data.reduce((sum, d) => sum + Math.max(0, Number(d.value)) / max, 0);
    let offset = 0;
    const items = data.map((d, index) => {
      const fraction = total > 0 ? Math.max(0, Number(d.value)) / max / total : 0;
      const start = offset;
      offset += fraction;
      return { ...d, fraction, start, color: chartColor(index), percent: `${Number((fraction * 100).toFixed(1))}%` };
    });
    return (
      <div className='chart chart-donut'>
        <svg viewBox='0 0 160 160' role='img' aria-label={String(node.kind)}>
          <title>{items.map((d) => `${d.label}: ${display(d.value)} (${d.percent})`).join('; ')}</title>
          <circle className='chart-ring-track' cx='80' cy='80' r='56' fill='none' strokeWidth='22' />
          {items.map((d, i) => (
            <circle
              key={i}
              data-item={i}
              cx='80'
              cy='80'
              r='56'
              fill='none'
              stroke={d.color}
              strokeWidth='22'
              pathLength='1'
              strokeDasharray={`${d.fraction} ${1 - d.fraction}`}
              strokeDashoffset={-d.start}
              transform='rotate(-90 80 80)'
            >
              <title>{`${d.label}: ${display(d.value)} (${d.percent})`}</title>
            </circle>
          ))}
        </svg>
        <ul className='chart-legend'>
          {items.map((d, i) => (
            <li key={i} className='chart-legend-item'>
              <span className='chart-legend-swatch' aria-hidden='true' style={{ backgroundColor: d.color }} />
              <span className='chart-legend-label'>{d.label}</span>
              <strong className='chart-number'>{display(d.value)}</strong>
              <span className='chart-number chart-percent'>{d.percent}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (node.kind !== 'line') {
    const signed = data.some((d) => Number(d.value) < 0);
    return (
      <ul className='chart chart-bars'>
        {data.map((d, i) => {
          const width = (Math.abs(Number(d.value)) / max) * (signed ? 50 : 100);
          const left = signed ? (Number(d.value) < 0 ? 50 - width : 50) : 0;
          return (
            <li key={i} className='chart-bar-row'>
              <span className='chart-bar-label'>{d.label}</span>
              <div className='chart-bar-track' aria-hidden='true' title={`${d.label}: ${display(d.value)}`}>
                <span className='chart-bar-zero' style={{ left: signed ? '50%' : '0%' }} />
                <span className='chart-bar-fill' style={{ left: `${left}%`, width: `${width}%` }} />
              </div>
              <strong className='chart-number'>{display(d.value)}</strong>
            </li>
          );
        })}
      </ul>
    );
  }
  const low = Math.min(0, ...data.map((d) => Number(d.value) / max));
  const high = Math.max(0, ...data.map((d) => Number(d.value) / max));
  const x = (index: number) => 20 + (index / Math.max(1, data.length - 1)) * 360;
  const y = (value: number) => 120 - ((value / max - low) / (high - low || 1)) * 95;
  const points = data.map((d, i) => `${x(i)},${y(Number(d.value))}`).join(' ');
  return (
    <div className='chart chart-line'>
      <svg viewBox='0 0 400 150' role='img' aria-label='line'>
        <title>{data.map((d, i) => `${i + 1}. ${d.label}: ${display(d.value)}`).join('; ')}</title>
        <polyline points={points} fill='none' stroke='var(--color-primary)' strokeWidth='3' />
        {data.map((d, i) => (
          <circle key={i} cx={x(i)} cy={y(Number(d.value))} r='3' fill='var(--color-primary)'>
            <title>{`${i + 1}. ${d.label}: ${display(d.value)}`}</title>
          </circle>
        ))}
        {data.length <= 12 &&
          data.map((d, i) => (
            <text key={i} x={x(i)} y='143' textAnchor='middle' fill='currentColor' fontSize='10'>
              {i + 1}
            </text>
          ))}
      </svg>
      <ol className='chart-line-values'>
        {data.map((d, i) => (
          <li key={i}>
            <span>{d.label}</span>
            <strong className='chart-number'>{display(d.value)}</strong>
          </li>
        ))}
      </ol>
    </div>
  );
}
export function renderNode(
  value: GenuiNode,
  key: React.Key,
  onAction: GenuiBlockProps['onAction'],
  depth: number,
  state: AnswersState
): React.ReactNode {
  const node = value as Node;
  const children = () => (node.items as GenuiNode[]).map((n, i) => renderNode(n, i, onAction, depth + 1, state));
  const id = String(node.id ?? node.group ?? '');
  const field = state.fields[id];
  const label = String(node.label ?? '');
  const wrapped = (child: React.ReactNode) => (
    <div key={key} className='field'>
      <span>{label}</span>
      {child}
    </div>
  );
  switch (node.type) {
    case 'row':
      return (
        <div key={key} className='row'>
          {children()}
        </div>
      );
    case 'col':
      return (
        <div key={key} className='column'>
          {children()}
        </div>
      );
    case 'grid':
      return (
        <div key={key} className='grid' style={{ gridTemplateColumns: `repeat(${node.cols},minmax(0,1fr))` }}>
          {children()}
        </div>
      );
    case 'card':
      return (
        <Card key={key} title={String(node.title ?? '')}>
          {children()}
        </Card>
      );
    case 'text':
      return <Typography.Paragraph key={key}>{String(node.content ?? '')}</Typography.Paragraph>;
    case 'badge':
      return <Tag key={key}>{String(node.label ?? '')}</Tag>;
    case 'divider':
      return <Divider key={key} />;
    case 'spacer':
      return <div key={key} style={{ height: Math.min(64, Number(node.height) || 12) }} />;
    case 'list': {
      const query = state.fields[String(node.filter)]?.toLowerCase() ?? '';
      return (
        <ul key={key}>
          {(node.items as string[])
            .filter((s) => s.toLowerCase().includes(query))
            .map((s, i) => (
              <li key={i}>{s}</li>
            ))}
        </ul>
      );
    }
    case 'stat':
      return (
        <div key={key} className='stat'>
          <span>{label}</span>
          <strong>{display(node.value)}</strong>
          <small>{String(node.delta ?? '')}</small>
        </div>
      );
    case 'progress':
      return (
        <div key={key}>
          {label}
          <Progress percent={Math.max(0, Math.min(100, Number(node.value)))} />
        </div>
      );
    case 'chart':
      return <Chart key={key} node={node} />;
    case 'diagram':
      return <DiagramNode key={key} node={node as unknown as GenuiDiagram} />;
    case 'table': {
      const columns = node.columns as string[];
      const query = (state.fields[String(node.filter)] ?? '').toLowerCase();
      const sort = columns.indexOf(state.fields[String(node.sortField)] ?? '');
      const rows = (node.rows as unknown[][])
        .filter((row) => row.some((cell) => display(cell).toLowerCase().includes(query)))
        .slice();
      if (sort >= 0)
        rows.sort((a, b) => display(a[sort]).localeCompare(display(b[sort]), undefined, { numeric: true }));
      return (
        <div key={key} className='column'>
          {typeof node.title === 'string' && node.title && <Typography.Text bold>{node.title}</Typography.Text>}
          <Table
            size='small'
            pagination={false}
            scroll={{ x: true }}
            columns={columns.map((title, i) => ({ title, dataIndex: String(i) }))}
            data={rows.map((row, i) => ({
              key: i,
              ...Object.fromEntries(row.map((cell, j) => [String(j), display(cell)])),
            }))}
          />
        </div>
      );
    }
    case 'input':
      return wrapped(
        node.inputType === 'number' ? (
          <InputNumber
            aria-label={label}
            value={field === undefined ? Number(node.value ?? 0) : Number(field)}
            onChange={(v) => state.setField(id, String(v ?? ''))}
          />
        ) : (
          <Input
            aria-label={label}
            placeholder={String(node.placeholder ?? '')}
            value={field ?? String(node.value ?? '')}
            onChange={(v) => state.setField(id, v)}
          />
        )
      );
    case 'select':
      return wrapped(
        <Select
          aria-label={label}
          options={node.options as string[]}
          value={field ?? (node.selected === undefined ? undefined : (node.options as string[])[Number(node.selected)])}
          onChange={(v) => state.setField(id, String(v))}
        />
      );
    case 'radio':
      return wrapped(
        <Radio.Group
          value={state.answers[id] ?? (node.options as string[])[Number(node.selected)]}
          options={node.options as string[]}
          onChange={(v) => state.setAnswer(id, String(v))}
        />
      );
    case 'checkbox': {
      const choice = node[GENUI_CHECKBOX_VALUE] ?? label;
      return (
        <Checkbox
          key={key}
          checked={state.multiAnswers[id]?.includes(choice) ?? node.checked === true}
          onChange={(v) => state.setMultiAnswer(id, choice, v)}
        >
          {label}
        </Checkbox>
      );
    }
    case 'slider':
      return wrapped(
        <Slider
          min={Number(node.min ?? 0)}
          max={Number(node.max ?? 100)}
          step={Number(node.step ?? 1)}
          value={Number(field ?? node.value ?? node.min ?? 0)}
          onChange={(v) => state.setField(id, String(v))}
        />
      );
    case 'submit':
      return (
        <Button key={key} type='primary' onClick={() => onAction?.('submit', { type: 'submit' })}>
          {label}
        </Button>
      );
    default:
      return null;
  }
}
