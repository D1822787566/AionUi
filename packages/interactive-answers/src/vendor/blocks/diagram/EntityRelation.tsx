import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@arco-design/web-react';
import type { GenuiDiagram } from '../../spec';
import { t } from '../../i18n/runtime';
import { layoutEntities } from './erLayout';
import { inkAt, type DiagramPalette } from './theme';
import css from './EntityRelation.module.css';
import diagramCss from '../../GenuiBlock.module.css';

/** Local ER exploration never persists a form state or calls the model-action bridge. */
export function EntityRelation({
  node,
  palette,
  run,
  onReplay,
}: {
  node: GenuiDiagram;
  palette: DiagramPalette;
  run: number;
  onReplay: () => void;
}) {
  const uid = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [width, setWidth] = useState(900);
  const [allFields, setAllFields] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState<number>();
  const [selection, setSelection] = useState<{ scope: GenuiDiagram; id: string }>();
  const selected = selection?.scope === node ? node.nodes.find((item) => item.id === selection.id) : undefined;
  const layout = useMemo(() => layoutEntities(node, allFields, width), [node, allFields, width]);
  const initial = Math.max(0.85, Math.min(1, width / layout.width));
  const scale = zoom ?? initial;
  const maxHeight = expanded ? 720 : 480;
  const height = Math.min(maxHeight, Math.max(220, layout.height * scale + 2));
  const selectedFields = layout.cards.find((card) => card.node.id === selected?.id)?.fields ?? [];
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width);
      if (next > 0) setWidth((current) => (Math.abs(current - next) > 1 ? next : current));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const changeScale = (next: number) => {
    const element = viewport.current;
    const value = Math.max(0.25, Math.min(2, next));
    const left = element
      ? ((element.scrollLeft + element.clientWidth / 2) / scale) * value - element.clientWidth / 2
      : 0;
    const top = element
      ? ((element.scrollTop + element.clientHeight / 2) / scale) * value - element.clientHeight / 2
      : 0;
    setZoom(value);
    requestAnimationFrame(() => {
      if (element) {
        element.scrollLeft = left;
        element.scrollTop = top;
      }
    });
  };
  const reset = () => {
    setZoom(undefined);
    if (viewport.current) {
      viewport.current.scrollLeft = 0;
      viewport.current.scrollTop = 0;
    }
  };
  const select = (id: string) => setSelection({ scope: node, id });
  return (
    <figure className={css.figure} data-genui-diagram data-er-view={allFields ? 'fields' : 'overview'}>
      <div className={css.header}>
        <figcaption className={css.title}>{node.title ?? t('dgm.er.title')}</figcaption>
        <Button
          size='mini'
          shape='round'
          aria-pressed={allFields}
          onClick={() => {
            setAllFields(!allFields);
            reset();
          }}
        >
          {t(allFields ? 'dgm.er.overview' : 'dgm.er.allFields')}
        </Button>
        <Button size='mini' shape='round' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {t(expanded ? 'dgm.er.collapse' : 'dgm.er.expand')}
        </Button>
      </div>
      <div className={css.tools} role='group' aria-label={t('dgm.er.navigation')}>
        <Button
          size='mini'
          aria-label={t('dgm.er.zoomOut')}
          disabled={scale <= 0.25}
          onClick={() => changeScale(scale / 1.2)}
        >
          −
        </Button>
        <output className={css.scale} aria-label={t('dgm.er.zoom')}>
          {Math.round(scale * 100)}%
        </output>
        <Button
          size='mini'
          aria-label={t('dgm.er.zoomIn')}
          disabled={scale >= 2}
          onClick={() => changeScale(scale * 1.2)}
        >
          +
        </Button>
        <Button
          size='mini'
          onClick={() => changeScale(Math.min(1, (width - 2) / layout.width, (maxHeight - 2) / layout.height))}
        >
          {t('dgm.er.fit')}
        </Button>
        <Button size='mini' onClick={reset}>
          {t('dgm.er.reset')}
        </Button>
        <Button
          size='mini'
          onClick={() => {
            reset();
            onReplay();
          }}
        >
          {t('dgm.replay')}
        </Button>
      </div>
      <div
        ref={viewport}
        className={css.viewport}
        style={{ height, marginTop: 8 }}
        tabIndex={0}
        role='region'
        aria-label={t('dgm.er.canvas')}
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target instanceof Element && event.target.closest('[data-node-id]'))) return;
          const element = event.currentTarget;
          drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
          element.setPointerCapture?.(event.pointerId);
          element.dataset.dragging = 'true';
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
          event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
        }}
        onPointerUp={(event) => {
          drag.current = null;
          event.currentTarget.dataset.dragging = 'false';
        }}
        onPointerCancel={(event) => {
          drag.current = null;
          event.currentTarget.dataset.dragging = 'false';
        }}
        onLostPointerCapture={(event) => {
          drag.current = null;
          event.currentTarget.dataset.dragging = 'false';
        }}
      >
        <svg
          className={css.svg}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width * scale}
          height={layout.height * scale}
          role='group'
          aria-label={t('dgm.er.title')}
          data-coordinate-layout={layout.authored}
        >
          <defs>
            <marker id={`er-${uid}-arrow`} markerWidth={8} markerHeight={6} refX={7} refY={3} orient='auto'>
              <polygon points='0 0, 8 3, 0 6' fill={palette.muted} />
            </marker>
          </defs>
          <rect width={layout.width} height={layout.height} fill={palette.paper} />
          {layout.zones.map((zone, i) => (
            <g key={i} data-er-zone={zone.label}>
              <rect
                {...{ x: zone.box.x, y: zone.box.y, width: zone.box.w, height: zone.box.h }}
                rx={8}
                fill={inkAt(palette.ink, 0.02)}
                stroke={palette.rule}
                strokeDasharray='4 4'
              />
              <text x={zone.box.x + 10} y={zone.box.y + 17} fontSize={12} fill={palette.soft}>
                {zone.label}
              </text>
            </g>
          ))}
          {layout.connections.map((connection, i) => (
            <path
              key={`${run}-${i}`}
              data-er-edge={i}
              data-from={connection.edge.from}
              data-to={connection.edge.to}
              d={connection.path}
              fill='none'
              stroke={
                selected && (connection.edge.from === selected.id || connection.edge.to === selected.id)
                  ? palette.accent
                  : palette.muted
              }
              strokeWidth={1.2}
              strokeDasharray={connection.edge.kind === 'dashed' ? '5 4' : undefined}
              markerEnd={`url(#er-${uid}-arrow)`}
            >
              <title>{connection.edge.label}</title>
            </path>
          ))}
          {layout.connections.map(
            (connection, i) =>
              connection.label && (
                <g key={i} data-er-label={i}>
                  <rect
                    x={connection.label.box.x}
                    y={connection.label.box.y}
                    width={connection.label.box.w}
                    height={connection.label.box.h}
                    rx={4}
                    fill={palette.paper}
                  />
                  <text
                    x={connection.label.box.x + connection.label.box.w / 2}
                    y={connection.label.box.y + 13}
                    textAnchor='middle'
                    fontSize={11}
                    fill={palette.muted}
                  >
                    {connection.label.lines.map((line, j) => (
                      <tspan key={j} x={connection.label!.box.x + connection.label!.box.w / 2} dy={j ? 15 : 0}>
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              )
          )}
          {layout.cards.map((card) => (
            <g
              key={`${run}-${card.node.id}`}
              className={`${css.card} ${diagramCss.diagramNodeEnter}`}
              data-node-id={card.node.id}
              role='button'
              tabIndex={0}
              aria-label={card.node.label}
              aria-pressed={selected?.id === card.node.id}
              onClick={() => select(card.node.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  select(card.node.id);
                }
              }}
            >
              <title>{[card.node.label, card.node.sub, card.node.description].filter(Boolean).join('\n')}</title>
              <rect
                x={card.box.x}
                y={card.box.y}
                width={card.box.w}
                height={card.box.h}
                rx={8}
                fill={palette.paper2}
                stroke={selected?.id === card.node.id ? palette.accent : palette.muted}
              />
              <text x={card.box.x + 12} y={card.box.y + 24} fontSize={14} fontWeight={600} fill={palette.ink}>
                {card.title.map((line, j) => (
                  <tspan key={j} x={card.box.x + 12} dy={j ? 18 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
              {card.subtitle.length > 0 && (
                <text
                  x={card.box.x + 12}
                  y={card.box.y + 18 + card.title.length * 18}
                  fontSize={11}
                  fill={palette.soft}
                >
                  {card.subtitle.map((line, j) => (
                    <tspan key={j} x={card.box.x + 12} dy={j ? 15 : 0}>
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
              {card.lines.length > 0 && (
                <text x={card.box.x + 12} y={card.box.y + card.fieldY} fontSize={12} fill={palette.muted}>
                  {card.lines.map((line, j) => (
                    <tspan key={j} x={card.box.x + 12} dy={j ? 18 : 0}>
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
              <text x={card.box.x + 12} y={card.box.y + card.box.h - 12} fontSize={11} fill={palette.soft}>
                {t('dgm.er.fieldCount', { count: card.fields.length })}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <p className={css.hint}>{t('dgm.er.hint')}</p>
      {selected && (
        <section className={css.details} aria-label={t('dgm.er.details')} aria-live='polite'>
          <header>
            <strong>{selected.label}</strong>
            <Button size='mini' onClick={() => setSelection(undefined)}>
              {t('dgm.er.close')}
            </Button>
          </header>
          {selected.sub && <span className={css.tableName}>{selected.sub}</span>}
          <div className={css.fields}>
            {selectedFields.map((field, i) => (
              <p className={css.field} key={i}>
                {field}
              </p>
            ))}
          </div>
        </section>
      )}
    </figure>
  );
}
