import type { GenuiDiagram, GenuiDiagramNode, GenuiDiagramEdge } from '../../spec';
import { GENUI_LIMITS } from '../../genui-runtime/limits';
import { detourAroundNodes, drawDetour, routeEdge, labelGeometry, wrapNodeText, type Box } from './geometry';

export type ErCard = {
  node: GenuiDiagramNode;
  box: Box;
  title: string[];
  subtitle: string[];
  fields: string[];
  visibleFields: string[];
  lines: string[];
  fieldY: number;
};
type ErZone = { label: string; box: Box };
type ErEdge = { edge: GenuiDiagramEdge; path: string; label?: { box: Box; lines: string[] } };
const CARD_WIDTH = 236;
const GAP = 72;
const PAD = 32;
const LINE = 18;
const overlaps = (a: Box, b: Box, gap = 0) =>
  a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
const textLines = (value: string, width: number, size: number) =>
  wrapNodeText(value, width, size, 256).map((line) => line.text);

/** Keep every supplied field; compact mode changes presentation only. */
export function entityFields(node: GenuiDiagramNode): string[] {
  return (node.description ?? node.sub ?? '')
    .split(/[;\n]/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function makeCard(node: GenuiDiagramNode, allFields: boolean): ErCard {
  const fields = entityFields(node);
  const keys = fields.filter((field) => /(?:^|[\s:(])(?:PK|FK)(?:[\s:),]|$)/i.test(field));
  const visibleFields = allFields ? fields : keys.slice(0, 2);
  const title = textLines(node.label, CARD_WIDTH - 24, 14);
  const subtitle = node.sub ? textLines(node.sub, CARD_WIDTH - 24, 11) : [];
  const lines = visibleFields.flatMap((field) => textLines(field, CARD_WIDTH - 24, 12));
  const fieldY = 14 + title.length * LINE + (subtitle.length ? 6 + subtitle.length * 15 : 0) + 12;
  return {
    node,
    title,
    subtitle,
    fields,
    visibleFields,
    lines,
    fieldY,
    box: { x: node.x ?? 0, y: node.y ?? 0, w: CARD_WIDTH, h: fieldY + lines.length * LINE + 27 },
  };
}

/** Stable neighbor ordering keeps related tables together without changing business relationships. */
function relatedOrder(cards: ErCard[], edges: GenuiDiagramEdge[]): ErCard[] {
  const byId = new Map(cards.map((card) => [card.node.id, card]));
  const result: ErCard[] = [];
  const seen = new Set<string>();
  for (const seed of cards) {
    const queue = [seed.node.id];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id) || !byId.has(id)) continue;
      seen.add(id);
      result.push(byId.get(id)!);
      for (const edge of edges) {
        if (edge.from === id) queue.push(edge.to);
        if (edge.to === id) queue.push(edge.from);
      }
    }
  }
  return result;
}

/** ER-only layout: validate authored coordinates, otherwise pack related cards inside their business domains. */
export function layoutEntities(node: GenuiDiagram, allFields: boolean, availableWidth: number) {
  const cards = node.nodes.slice(0, GENUI_LIMITS.maxDiagramNodes).map((entity) => makeCard(entity, allFields));
  const edges = (node.edges ?? []).slice(0, GENUI_LIMITS.maxDiagramEdges);
  const declaredZones = (node.zones ?? []).slice(0, GENUI_LIMITS.maxDiagramZones);
  const membership = new Map(
    cards.map((card) => [
      card.node.id,
      declaredZones.findIndex(
        (zone) =>
          card.node.x !== undefined &&
          card.node.y !== undefined &&
          card.node.x >= (zone.x ?? 0) &&
          card.node.x <= (zone.x ?? 0) + (zone.w ?? 100) &&
          card.node.y >= (zone.y ?? 0) &&
          card.node.y <= (zone.y ?? 0) + (zone.h ?? 100)
      ),
    ])
  );
  const authored =
    cards.every(
      (card) =>
        Number.isFinite(card.node.x) &&
        Number.isFinite(card.node.y) &&
        Math.abs(card.box.x) < 8000 &&
        Math.abs(card.box.y) < 8000
    ) && !cards.some((card, i) => cards.slice(i + 1).some((other) => overlaps(card.box, other.box, 8)));
  if (!authored) {
    const columns = Math.max(1, Math.min(4, Math.floor((availableWidth - PAD * 2 + GAP) / (CARD_WIDTH + GAP))));
    let top = PAD + (declaredZones.length ? 24 : 0);
    for (const group of [...declaredZones.map((_, i) => i), -1]) {
      const items = relatedOrder(
        cards.filter((card) => membership.get(card.node.id) === group),
        edges
      );
      let row = top;
      for (let i = 0; i < items.length; i += columns) {
        const members = items.slice(i, i + columns);
        members.forEach((card, col) => {
          card.box.x = PAD + col * (CARD_WIDTH + GAP);
          card.box.y = row;
        });
        row += Math.max(...members.map((card) => card.box.h)) + GAP;
      }
      if (items.length) top = row + 24;
    }
  } else {
    const minX = Math.min(...cards.map((card) => card.box.x));
    const minY = Math.min(...cards.map((card) => card.box.y));
    cards.forEach((card) => {
      card.box.x += PAD - minX;
      card.box.y += PAD + 24 - minY;
    });
  }
  const zones: ErZone[] = declaredZones.flatMap((zone, index) => {
    const members = cards.filter((card) => membership.get(card.node.id) === index);
    if (!members.length) return [];
    const x = Math.min(...members.map((card) => card.box.x)) - 12;
    const y = Math.min(...members.map((card) => card.box.y)) - 30;
    return [
      {
        label: zone.label,
        box: {
          x,
          y,
          w: Math.max(...members.map((card) => card.box.x + card.box.w)) - x + 12,
          h: Math.max(...members.map((card) => card.box.y + card.box.h)) - y + 12,
        },
      },
    ];
  });
  const occupied: Box[] = [...cards.map((card) => card.box), ...zones.map((zone) => ({ ...zone.box, h: 22 }))];
  let width = Math.max(260, ...cards.map((card) => card.box.x + card.box.w + PAD));
  let height = Math.max(160, ...cards.map((card) => card.box.y + card.box.h + PAD));
  const byId = new Map(cards.map((card) => [card.node.id, card.box]));
  const connections: ErEdge[] = edges.flatMap((edge) => {
    const from = byId.get(edge.from),
      to = byId.get(edge.to);
    if (!from || !to) return [];
    const points = detourAroundNodes(
      from,
      to,
      cards.filter((card) => card.box !== from && card.box !== to).map((card) => card.box)
    );
    const route = routeEdge(from, to);
    const directLabel = labelGeometry(route.a, route.b);
    const routed = points ? drawDetour(points) : { d: route.d, labelCx: directLabel.cx, labelCy: directLabel.cy };
    if (points) {
      width = Math.max(width, ...points.map((p) => p.x + PAD));
      height = Math.max(height, ...points.map((p) => p.y + PAD));
    }
    const connection: ErEdge = { edge, path: routed.d };
    if (edge.label?.trim()) {
      const lines = textLines(edge.label, 190, 11);
      const labelWidth = Math.min(
        206,
        Math.max(
          46,
          ...lines.map(
            (line) => Array.from(line).reduce((sum, c) => sum + (c.codePointAt(0)! > 255 ? 11 : 6.6), 0) + 16
          )
        )
      );
      const base = {
        x: routed.labelCx - labelWidth / 2,
        y: routed.labelCy - 10,
        w: labelWidth,
        h: lines.length * 15 + 6,
      };
      let box: Box | undefined;
      for (let distance = 0; distance <= 360 && !box; distance += 18) {
        for (const [dx, dy] of [
          [0, -distance],
          [0, distance],
          [-distance, 0],
          [distance, 0],
          [-distance, -distance],
          [distance, distance],
        ]) {
          const candidate = { ...base, x: Math.max(4, base.x + dx), y: Math.max(4, base.y + dy) };
          if (!occupied.some((obstacle) => overlaps(candidate, obstacle, 5))) {
            box = candidate;
            break;
          }
        }
      }
      box ??= { ...base, x: PAD, y: height };
      occupied.push(box);
      width = Math.max(width, box.x + box.w + PAD);
      height = Math.max(height, box.y + box.h + PAD);
      connection.label = { box, lines };
    }
    return [connection];
  });
  return { cards, zones, connections, width, height, authored };
}
