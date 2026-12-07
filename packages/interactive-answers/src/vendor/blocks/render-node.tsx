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

type Node = GenuiNode & Record<string, unknown>;
const display = (v: unknown): string =>
  typeof v === 'object' && v !== null && 'display' in v
    ? String(v.display)
    : typeof v === 'object' && v !== null && 'formatted' in v
      ? String(v.formatted)
      : String(v ?? '');
function Chart({ node }: { node: Node }) {
  const data = node.data as Array<{ label: string; value: number }>;
  const max = Math.max(1, ...data.map((d) => Math.abs(Number(d.value))));
  if (node.kind === 'donut') {
    const total = data.reduce((sum, d) => sum + Math.max(0, Number(d.value)), 0) || 1;
    let offset = 0;
    return (
      <div className='chart'>
        <svg viewBox='0 0 200 140' role='img' aria-label={String(node.kind)}>
          {data.map((d, i) => {
            const fraction = Math.max(0, Number(d.value)) / total;
            const start = offset;
            offset += fraction;
            return (
              <circle
                key={i}
                cx='100'
                cy='70'
                r='48'
                fill='none'
                stroke={`var(--chart-${i % 6})`}
                strokeWidth='22'
                pathLength='1'
                strokeDasharray={`${fraction} ${1 - fraction}`}
                strokeDashoffset={-start}
                transform='rotate(-90 100 70)'
              />
            );
          })}
        </svg>
        <ul>
          {data.map((d, i) => (
            <li key={i}>
              {d.label}: {display(d.value)}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const points = data
    .map((d, i) => `${20 + (i / Math.max(1, data.length - 1)) * 360},${120 - (Number(d.value) / max) * 95}`)
    .join(' ');
  return (
    <div className='chart'>
      <svg viewBox='0 0 400 150' role='img' aria-label={String(node.kind || 'bars')}>
        {node.kind === 'line' ? (
          <polyline points={points} fill='none' stroke='var(--color-primary)' strokeWidth='3' />
        ) : (
          data.map((d, i) => (
            <rect
              key={i}
              x={20 + (i * 360) / Math.max(1, data.length)}
              y={120 - (Math.max(0, Number(d.value)) / max) * 95}
              width={Math.max(1, 300 / Math.max(1, data.length))}
              height={(Math.abs(Number(d.value)) / max) * 95}
              fill='var(--color-primary)'
            />
          ))
        )}
        {data.length <= 12 &&
          data.map((d, i) => (
            <text key={i} x={20 + (i * 360) / Math.max(1, data.length)} y='143' fill='currentColor' fontSize='10'>
              {d.label}
            </text>
          ))}
      </svg>
      <div className='chart-values'>
        {data.map((d, i) => (
          <span key={i}>
            {d.label}: {display(d.value)}
          </span>
        ))}
      </div>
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
        <Table
          key={key}
          size='small'
          pagination={false}
          scroll={{ x: true }}
          columns={columns.map((title, i) => ({ title, dataIndex: String(i) }))}
          data={rows.map((row, i) => ({
            key: i,
            ...Object.fromEntries(row.map((cell, j) => [String(j), display(cell)])),
          }))}
        />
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
