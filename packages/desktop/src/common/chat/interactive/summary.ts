/** Readable, non-executable data summary; raw model content stays available separately. */
export function summarizeSpec(value: unknown, depth = 0): string[] {
  if (depth > 12 || !value || typeof value !== 'object') return [];
  const node = value as Record<string, unknown>;
  const lines: string[] = [];
  if (typeof node.title === 'string') lines.push(node.title);
  if (typeof node.content === 'string') lines.push(node.content);
  if (node.type === 'badge' && typeof node.label === 'string') lines.push(node.label);
  if (node.type === 'stat' || node.type === 'progress')
    lines.push(`${String(node.label ?? '')}: ${typeof node.value === 'object' ? 'ƒ' : String(node.value ?? '')}`);
  if (node.type === 'table' && Array.isArray(node.columns) && Array.isArray(node.rows)) {
    lines.push(node.columns.map(String).join(' | '));
    for (const row of node.rows.slice(0, 500))
      if (Array.isArray(row)) lines.push(row.map((v) => (typeof v === 'object' ? 'ƒ' : String(v))).join(' | '));
  }
  if (node.type === 'chart' && Array.isArray(node.data))
    for (const item of node.data.slice(0, 500))
      if (item && typeof item === 'object') lines.push(`${String(item.label ?? '')}: ${String(item.value ?? '')}`);
  if (['input', 'select', 'slider', 'checkbox', 'radio', 'submit'].includes(String(node.type)))
    lines.push(String(node.label ?? node.type));
  if (Array.isArray(node.items))
    for (const child of node.items.slice(0, 200))
      lines.push(...(typeof child === 'string' ? [child] : summarizeSpec(child, depth + 1)));
  return lines;
}
/** Add a static summary to copied/exported fences without exporting executable code. */
export function withInteractiveSummaries(markdown: string): string {
  const lines = markdown.split('\n');
  const additions = new Map<number, string>();
  let open: { marker: string; width: number; interactive: boolean; line: number } | undefined;
  for (let i = 0; i < lines.length; i++) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (open) {
      if (match && match[1][0] === open.marker && match[1].length >= open.width && match[2].trim() === '') {
        if (open.interactive) {
          const raw = lines.slice(open.line + 1, i).join('\n');
          if (raw.length <= 262144) {
            try {
              const summary = summarizeSpec(JSON.parse(raw));
              if (summary.length) additions.set(open.line, summary.join('\n') + '\n');
            } catch {
              /* Preserve malformed data verbatim. */
            }
          }
        }
        open = undefined;
      }
    } else if (match) {
      open = { marker: match[1][0], width: match[1].length, interactive: match[2].trim() === 'dsh-ui', line: i };
    }
  }
  return lines.map((line, i) => (additions.has(i) ? additions.get(i) + '\n' : '') + line).join('\n');
}
