/**
 * Kind-specific diagram renderers for the offline dsh-ui subset.
 *
 * The editorial graph renderer covers coordinate and layered kinds; these
 * renderers add the shapes that read wrong as plain boxes: sequence lifelines,
 * ER entities, gantt bars, timelines, radar, quadrants, bands and sets.
 * Every shape is plain SVG, follows the host palette and replays locally.
 */
import React, { useId, useState } from 'react';
import { Button } from '@arco-design/web-react';
import { t } from '../../i18n/runtime.ts';
import css from '../../GenuiBlock.module.css';
import type { GenuiDiagram, GenuiDiagramNode } from '../../spec.ts';
import { inkAt, type DiagramPalette } from './theme.ts';

const truncate = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value;

const fieldLines = (node: GenuiDiagramNode): string[] =>
  (node.description ?? node.sub ?? '')
    .split(/[;\n]/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6);

function Frame({
  node,
  title,
  onReplay,
  children,
}: {
  node: GenuiDiagram;
  title: string | undefined;
  onReplay: () => void;
  children: React.ReactNode;
}) {
  const [selected, setSelected] = useState('');
  const item = node.nodes.find((n) => n.id === selected);
  const select = (target: EventTarget | null) => {
    if (target instanceof Element) setSelected(target.closest('[data-node-id]')?.getAttribute('data-node-id') ?? '');
  };
  return (
    <figure className='genui-diagram' data-genui-diagram style={{ margin: 0 }}>
      <div className={css.diagramBar}>
        <figcaption style={{ fontWeight: 600, fontSize: 14 }}>{title ?? t('dgm.title')}</figcaption>
        <Button size='mini' shape='round' onClick={onReplay}>
          {t('dgm.replay')}
        </Button>
      </div>
      <div
        onClick={(e) => select(e.target)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            select(e.target);
          }
        }}
      >
        {children}
      </div>
      {item && (
        <section className={css.diagramDetails} aria-live='polite'>
          <span className={css.diagramDetailsHeading}>{t('dgm.details')}</span>
          <strong>{item.label}</strong>
          <div>{item.description ?? item.sub ?? ''}</div>
        </section>
      )}
    </figure>
  );
}

function Defs({ uid, palette }: { uid: string; palette: DiagramPalette }) {
  return (
    <defs>
      <marker id={`${uid}-arrow`} markerWidth={8} markerHeight={6} refX={7} refY={3} orient='auto'>
        <polygon points='0 0, 8 3, 0 6' fill={palette.muted} />
      </marker>
      <marker id={`${uid}-arrow-accent`} markerWidth={8} markerHeight={6} refX={7} refY={3} orient='auto'>
        <polygon points='0 0, 8 3, 0 6' fill={palette.accent} />
      </marker>
    </defs>
  );
}

function Sequence({ node, palette, run, onReplay }: Props) {
  const uid = useId();
  const people = node.nodes.slice(0, 5);
  const messages = (node.edges ?? []).slice(0, 12);
  const width = Math.max(440, people.length * 160);
  const top = 24;
  const first = 96;
  const gap = 36;
  const height = first + messages.length * gap + 30;
  const x = (index: number) => 80 + (index / Math.max(1, people.length - 1)) * (width - 160);
  const indexOf = (id: string) =>
    Math.max(
      0,
      people.findIndex((p) => p.id === id)
    );
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='sequence diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <Defs uid={`seq-${uid}-${run}`} palette={palette} />
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {people.map((person, i) => (
          <g
            key={`${run}-${person.id}`}
            data-node-id={person.id}
            role='button'
            tabIndex={0}
            aria-label={person.label}
            className={css.diagramNodeEnter}
            style={{ animationDelay: `${i * 320}ms` }}
          >
            <rect
              x={x(i) - 60}
              y={top}
              width={120}
              height={38}
              rx={7}
              fill={palette.paper2}
              stroke={person.type === 'focal' ? palette.accent : palette.muted}
            />
            <text x={x(i)} y={top + 17} textAnchor='middle' fill={palette.ink} fontSize={12} fontWeight={600}>
              {truncate(person.label, 14)}
            </text>
            {person.sub && (
              <text x={x(i)} y={top + 30} textAnchor='middle' fill={palette.soft} fontSize={9}>
                {truncate(person.sub, 18)}
              </text>
            )}
            <line
              x1={x(i)}
              y1={top + 38}
              x2={x(i)}
              y2={height - 14}
              stroke={inkAt(palette.ink, 0.16)}
              strokeDasharray='4 5'
            />
          </g>
        ))}
        {messages.map((message, i) => {
          const a = indexOf(message.from);
          const b = indexOf(message.to);
          const y = first + i * gap;
          const same = a === b;
          return (
            <g key={`${run}-m-${i}`} className={css.diagramEdge} style={{ animationDelay: `${160 + i * 680}ms` }}>
              {same ? (
                <path
                  d={`M ${x(a)} ${y - 8} q 42 -22 42 8 q 0 24 -42 8`}
                  fill='none'
                  stroke={palette.link}
                  strokeWidth={1.3}
                  markerEnd={`url(#seq-${uid}-${run}-arrow)`}
                />
              ) : (
                <line
                  x1={x(a)}
                  y1={y}
                  x2={x(b)}
                  y2={y}
                  stroke={message.kind === 'accent' ? palette.accent : palette.muted}
                  strokeWidth={1.3}
                  strokeDasharray={message.kind === 'dashed' ? '5 4' : undefined}
                  markerEnd={`url(#seq-${uid}-${run}-arrow)`}
                />
              )}
              <text x={(x(a) + x(b)) / 2} y={y - 6} textAnchor='middle' fill={palette.soft} fontSize={9.5}>
                {truncate(message.label ?? '', 22)}
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function EntityRelation({ node, palette, run, onReplay }: Props) {
  const uid = useId();
  const entities = node.nodes.slice(0, 12);
  const rows = Math.ceil(entities.length / 2);
  const cardW = 210;
  const cardH = (entity: GenuiDiagramNode) => 52 + fieldLines(entity).length * 18;
  const rowGap = 36;
  const width = 500;
  const rowTops = [30];
  for (let r = 0; r < rows; r++)
    rowTops.push(rowTops[r] + Math.max(...entities.slice(r * 2, r * 2 + 2).map(cardH)) + rowGap);
  const positions = entities.map((entity, i) => ({
    entity,
    x: i % 2 === 0 ? 30 : width - 30 - cardW,
    y: rowTops[Math.floor(i / 2)],
  }));
  const height = rowTops[rows] + 10;
  const byId = new Map(positions.map((item) => [item.entity.id, item]));
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='entity relationship diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <Defs uid={`er-${uid}-${run}`} palette={palette} />
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {(node.edges ?? []).slice(0, 12).map((edge, i) => {
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.x + cardW;
          const y1 = from.y + 28;
          const x2 = to.x;
          const y2 = to.y + 28;
          return (
            <g key={`${run}-e-${i}`} className={css.diagramEdge} style={{ animationDelay: `${180 + i * 320}ms` }}>
              <path
                d={`M ${x1} ${y1} C ${x1 + 40} ${y1}, ${x2 - 40} ${y2}, ${x2} ${y2}`}
                fill='none'
                stroke={palette.muted}
                strokeWidth={1.2}
                markerEnd={`url(#er-${uid}-${run}-arrow)`}
              />
              {edge.label && (
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 5} textAnchor='middle' fill={palette.soft} fontSize={9}>
                  {truncate(edge.label, 14)}
                </text>
              )}
            </g>
          );
        })}
        {positions.map(({ entity, x, y }, i) => {
          const fields = fieldLines(entity);
          const h = cardH(entity);
          return (
            <g
              key={`${run}-${entity.id}`}
              data-node-id={entity.id}
              role='button'
              tabIndex={0}
              aria-label={entity.label}
              className={css.diagramNodeEnter}
              style={{ animationDelay: `${i * 320}ms` }}
            >
              <rect x={x} y={y} width={cardW} height={h} rx={7} fill={palette.paper2} stroke={palette.muted} />
              <rect x={x} y={y} width={cardW} height={26} rx={7} fill={inkAt(palette.ink, 0.05)} />
              <text x={x + 10} y={y + 17} fill={palette.ink} fontSize={11.5} fontWeight={600}>
                {truncate(entity.label, 24)}
              </text>
              {fields.map((field, j) => (
                <text key={j} x={x + 10} y={y + 42 + j * 18} fill={palette.muted} fontSize={9.5}>
                  {truncate(field, 34)}
                </text>
              ))}
              {fields.length === 0 && (
                <text x={x + 10} y={y + 42} fill={palette.soft} fontSize={9.5}>
                  {truncate(entity.sub ?? entity.description ?? '', 34)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Gantt({ node, palette, run, onReplay }: Props) {
  const tasks = node.nodes.slice(0, 12);
  const values = tasks.map((task, i) => ({
    task,
    start: Number(task.start ?? i),
    end: Number(task.end ?? (task.start ?? i) + 2),
  }));
  const min = Math.min(...values.map((v) => v.start));
  const max = Math.max(...values.map((v) => Math.max(v.start, v.end)));
  const width = 560;
  const left = 130;
  const plotW = width - left - 52;
  const rowH = 30;
  const height = 70 + values.length * rowH + 26;
  const x = (value: number) => left + ((value - min) / Math.max(1e-9, max - min)) * plotW;
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='gantt diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {[0, 0.25, 0.5, 0.75, 1].map((tick, i) => (
          <g key={i}>
            <line
              x1={left + tick * plotW}
              y1={44}
              x2={left + tick * plotW}
              y2={height - 22}
              stroke={inkAt(palette.ink, 0.08)}
            />
            <text x={left + tick * plotW} y={36} textAnchor='middle' fill={palette.soft} fontSize={8.5}>
              {String(Math.round(min + tick * (max - min)))}
            </text>
          </g>
        ))}
        {values.map((value, i) => {
          const y = 52 + i * rowH;
          const x1 = x(value.start);
          const w = Math.max(4, x(Math.max(value.start + 0.25, value.end)) - x1);
          return (
            <g
              key={`${run}-${value.task.id}`}
              data-node-id={value.task.id}
              role='button'
              tabIndex={0}
              aria-label={value.task.label}
              className={css.diagramNodeEnter}
              style={{ animationDelay: `${i * 320}ms` }}
            >
              <text x={12} y={y + 14} fill={palette.ink} fontSize={10}>
                {truncate(value.task.label, 16)}
              </text>
              <rect
                x={x1}
                y={y + 2}
                width={w}
                height={16}
                rx={5}
                fill={value.task.type === 'focal' ? palette.accent : palette.link}
                opacity={0.9}
              />
              {value.task.value !== undefined && (
                <text x={x1 + w + 6} y={y + 14} fill={palette.soft} fontSize={9}>
                  {value.task.value}%
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Timeline({ node, palette, run, onReplay }: Props) {
  const events = node.nodes
    .slice(0, 12)
    .map((event, i) => ({ event, at: Number(event.start ?? i) }))
    .sort((a, b) => a.at - b.at);
  const width = 620;
  const height = 190;
  const min = Math.min(...events.map((e) => e.at));
  const max = Math.max(...events.map((e) => e.at));
  const x = (value: number) => 50 + ((value - min) / Math.max(1e-9, max - min)) * (width - 100);
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='timeline diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        <line x1={40} y1={96} x2={width - 40} y2={96} stroke={inkAt(palette.ink, 0.2)} />
        {events.map(({ event, at }, i) => {
          const cx = x(at);
          const up = i % 2 === 0;
          const y = up ? 66 : 126;
          return (
            <g
              key={`${run}-${event.id}`}
              data-node-id={event.id}
              role='button'
              tabIndex={0}
              aria-label={event.label}
              className={css.diagramNodeEnter}
              style={{ animationDelay: `${i * 320}ms` }}
            >
              <line x1={cx} y1={96} x2={cx} y2={y} stroke={inkAt(palette.ink, 0.3)} />
              <circle cx={cx} cy={96} r={4} fill={event.type === 'focal' ? palette.accent : palette.link} />
              <text x={cx} y={up ? y - 8 : y + 16} textAnchor='middle' fill={palette.ink} fontSize={10}>
                {truncate(event.label, 14)}
              </text>
              <text x={cx} y={up ? y - 22 : y + 30} textAnchor='middle' fill={palette.soft} fontSize={8.5}>
                {truncate(event.tag ?? String(at), 12)}
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Radar({ node, palette, run, onReplay }: Props) {
  const axes = node.nodes.slice(0, 6);
  const width = 360;
  const height = 300;
  const cx = 180;
  const cy = 146;
  const radius = 100;
  const value = (index: number) => Math.max(0, Math.min(100, Number(axes[index].value ?? 0))) / 100;
  const point = (index: number, scale: number) => {
    const angle = -Math.PI / 2 + (index / axes.length) * Math.PI * 2;
    return `${cx + Math.cos(angle) * radius * scale},${cy + Math.sin(angle) * radius * scale}`;
  };
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='radar diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {[0.25, 0.5, 0.75, 1].map((scale) => (
          <polygon
            key={scale}
            points={axes.map((_, i) => point(i, scale)).join(' ')}
            fill='none'
            stroke={inkAt(palette.ink, 0.1)}
          />
        ))}
        {axes.map((axis, i) => {
          const angle = -Math.PI / 2 + (i / axes.length) * Math.PI * 2;
          const lx = cx + Math.cos(angle) * (radius + 18);
          const ly = cy + Math.sin(angle) * (radius + 18);
          return (
            <g key={axis.id}>
              <line x1={cx} y1={cy} x2={lx} y2={ly} stroke={inkAt(palette.ink, 0.08)} />
              <text
                x={lx}
                y={ly}
                textAnchor={Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}
                fill={palette.soft}
                fontSize={9}
              >
                {truncate(axis.label, 10)}
              </text>
            </g>
          );
        })}
        <g className={css.diagramNodeEnter} key={run}>
          <polygon
            points={axes.map((_, i) => point(i, value(i))).join(' ')}
            fill={palette.accentTint}
            stroke={palette.accent}
            strokeWidth={1.6}
          />
          {axes.map((axis, i) => {
            const p = point(i, value(i)).split(',');
            return <circle key={axis.id} cx={Number(p[0])} cy={Number(p[1])} r={3} fill={palette.accent} />;
          })}
        </g>
      </svg>
    </Frame>
  );
}

function Quadrant({ node, palette, run, onReplay }: Props) {
  const width = 420;
  const height = 340;
  const labels = (node.zones ?? []).map((zone) => zone.label).slice(0, 4);
  const fallback = ['I', 'II', 'III', 'IV'];
  const items = node.nodes.slice(0, 12);
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='quadrant diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        <rect x={40} y={30} width={340} height={280} rx={6} fill={palette.paper2} />
        <line x1={210} y1={30} x2={210} y2={310} stroke={inkAt(palette.ink, 0.18)} />
        <line x1={40} y1={170} x2={380} y2={170} stroke={inkAt(palette.ink, 0.18)} />
        {fallback.map((label, i) => (
          <text
            key={i}
            x={i % 2 === 0 ? 54 : 366}
            y={i < 2 ? 48 : 300}
            textAnchor={i % 2 === 0 ? 'start' : 'end'}
            fill={palette.soft}
            fontSize={8.5}
          >
            {truncate(labels[i] ?? label, 18)}
          </text>
        ))}
        {items.map((item, i) => {
          const px =
            40 + (item.x !== undefined ? Math.max(0, Math.min(100, item.x)) / 100 : ((i * 37) % 90) / 100) * 340;
          const py =
            30 + (item.y !== undefined ? Math.max(0, Math.min(100, item.y)) / 100 : ((i * 53) % 90) / 100) * 280;
          return (
            <g
              key={`${run}-${item.id}`}
              data-node-id={item.id}
              role='button'
              tabIndex={0}
              aria-label={item.label}
              className={css.diagramNodeEnter}
              style={{ animationDelay: `${i * 320}ms` }}
            >
              <circle cx={px} cy={py} r={5} fill={item.type === 'focal' ? palette.accent : palette.link} />
              <text x={px + 9} y={py + 3.5} fill={palette.ink} fontSize={9}>
                {truncate(item.label, 12)}
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Bands({ node, palette, run, onReplay, pyramid }: Props & { pyramid: boolean }) {
  const bands = node.nodes.slice(0, 6);
  const width = 440;
  const rowH = 46;
  const height = 30 + bands.length * rowH;
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label={pyramid ? 'pyramid diagram' : 'layers diagram'}
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {bands.map((band, i) => {
          const topW = pyramid ? 90 + i * 54 : 320;
          const bottomW = pyramid ? 90 + (i + 1) * 54 : 320;
          const y = 20 + i * rowH;
          const topX = (width - topW) / 2;
          const bottomX = (width - bottomW) / 2;
          return (
            <g
              key={`${run}-${band.id}`}
              data-node-id={band.id}
              role='button'
              tabIndex={0}
              aria-label={band.label}
              className={css.diagramNodeEnter}
              style={{ animationDelay: `${i * 320}ms` }}
            >
              <polygon
                points={`${topX},${y} ${topX + topW},${y} ${bottomX + bottomW},${y + rowH - 6} ${bottomX},${y + rowH - 6}`}
                fill={i % 2 === 0 ? inkAt(palette.accent, 0.12) : inkAt(palette.ink, 0.05)}
                stroke={palette.muted}
              />
              <text x={width / 2} y={y + rowH / 2 + 2} textAnchor='middle' fill={palette.ink} fontSize={11}>
                {truncate(band.label, 20)}
              </text>
              {band.value !== undefined && (
                <text x={width - 20} y={y + rowH / 2 + 2} textAnchor='end' fill={palette.soft} fontSize={9}>
                  {band.value}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Venn({ node, palette, run, onReplay }: Props) {
  const sets = node.nodes.slice(0, 3);
  const width = 420;
  const height = 280;
  const centers =
    sets.length === 2
      ? [
          { x: 165, y: 140 },
          { x: 255, y: 140 },
        ]
      : [
          { x: 210, y: 105 },
          { x: 160, y: 175 },
          { x: 260, y: 175 },
        ];
  const colors = [palette.link, palette.accent, palette.muted];
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label='venn diagram'
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {sets.map((set, i) => (
          <g
            key={`${run}-${set.id}`}
            data-node-id={set.id}
            role='button'
            tabIndex={0}
            aria-label={set.label}
            className={css.diagramNodeEnter}
            style={{ animationDelay: `${i * 320}ms` }}
          >
            <circle cx={centers[i].x} cy={centers[i].y} r={86} fill={colors[i]} opacity={0.18} stroke={colors[i]} />
            <text
              x={centers[i].x}
              y={centers[i].y - 96}
              textAnchor='middle'
              fill={palette.ink}
              fontSize={11}
              fontWeight={600}
            >
              {truncate(set.label, 14)}
            </text>
            {set.value !== undefined && (
              <text x={centers[i].x} y={centers[i].y + 100} textAnchor='middle' fill={palette.soft} fontSize={9}>
                {set.value}
              </text>
            )}
          </g>
        ))}
      </svg>
    </Frame>
  );
}

function Series({ node, palette, run, onReplay }: Props) {
  const points = node.nodes.slice(0, 16).map((item, i) => ({
    item,
    at: Number(item.start ?? i),
    value: Number(item.value ?? 0),
  }));
  const width = 460;
  const height = 220;
  const left = 44;
  const bottom = 180;
  const plotW = width - left - 52;
  const plotH = 130;
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value)));
  const min = Math.min(0, ...points.map((p) => p.value));
  const x = (index: number) => left + (index / Math.max(1, points.length - 1)) * plotW;
  const y = (value: number) => bottom - ((value - min) / Math.max(1e-9, max - min)) * plotH;
  const kind = node.kind;
  const atMin = Math.min(...points.map((p) => p.at));
  const atMax = Math.max(...points.map((p) => p.at));
  const sx = (at: number) => left + ((at - atMin) / (atMax - atMin || 1)) * plotW;
  return (
    <Frame node={node} title={node.title} onReplay={onReplay}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role='img'
        aria-label={`${kind} diagram`}
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10 }}
      >
        <rect width={width} height={height} fill={palette.paper} rx={10} />
        {[0, 1, 2, 3].map((i) => (
          <line
            key={i}
            x1={left}
            y1={bottom - (i * plotH) / 3}
            x2={width - 24}
            y2={bottom - (i * plotH) / 3}
            stroke={inkAt(palette.ink, 0.08)}
          />
        ))}
        {kind === 'line' ? (
          <g className={css.diagramNodeEnter} key={run}>
            <polyline
              points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
              fill='none'
              stroke={palette.accent}
              strokeWidth={2}
            />
            {points.map((p, i) => (
              <circle key={p.item.id} cx={x(i)} cy={y(p.value)} r={3} fill={palette.accent} />
            ))}
          </g>
        ) : (
          points.map((p, i) => {
            const barW = Math.max(4, plotW / Math.max(1, points.length) - 8);
            return (
              <g
                key={`${run}-${p.item.id}`}
                data-node-id={p.item.id}
                role='button'
                tabIndex={0}
                aria-label={p.item.label}
                className={css.diagramNodeEnter}
                style={{ animationDelay: `${i * 320}ms` }}
              >
                {kind === 'scatter' ? (
                  <circle cx={sx(p.at)} cy={y(p.value)} r={4} fill={palette.accent} />
                ) : (
                  <rect
                    x={x(i) - barW / 2}
                    y={y(Math.max(0, p.value))}
                    width={barW}
                    height={Math.abs(y(p.value) - y(0))}
                    rx={4}
                    fill={p.item.type === 'focal' ? palette.accent : palette.link}
                  />
                )}
                <text x={x(i)} y={bottom + 16} textAnchor='middle' fill={palette.soft} fontSize={8}>
                  {truncate(p.item.label, 8)}
                </text>
              </g>
            );
          })
        )}
      </svg>
    </Frame>
  );
}

type Props = {
  node: GenuiDiagram;
  palette: DiagramPalette;
  run: number;
  onReplay: () => void;
};

export function renderSpecial(ctx: Props): React.ReactNode | null {
  switch (ctx.node.kind) {
    case 'sequence':
      return <Sequence {...ctx} />;
    case 'er':
      return <EntityRelation {...ctx} />;
    case 'gantt':
      return <Gantt {...ctx} />;
    case 'timeline':
      return <Timeline {...ctx} />;
    case 'radar':
      return <Radar {...ctx} />;
    case 'quadrant':
      return <Quadrant {...ctx} />;
    case 'pyramid':
      return <Bands {...ctx} pyramid />;
    case 'layers':
      return <Bands {...ctx} pyramid={false} />;
    case 'venn':
      return <Venn {...ctx} />;
    case 'bar':
    case 'line':
    case 'scatter':
      return <Series {...ctx} />;
    default:
      return null;
  }
}
