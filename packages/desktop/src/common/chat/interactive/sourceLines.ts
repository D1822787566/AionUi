/** Match visible fences back to the persisted message, never to a display-only line number. */
export function interactiveSourceLines(original: string, visible: string): Record<number, number> {
  const collect = (text: string) => {
    const groups = new Map<string, number[]>();
    const lines = text.split('\n');
    let open: { marker: string; width: number; interactive: boolean; line: number } | undefined;
    for (let i = 0; i < lines.length; i++) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (!open) {
        if (match)
          open = { marker: match[1][0], width: match[1].length, interactive: match[2].trim() === 'dsh-ui', line: i };
      } else if (match && match[1][0] === open.marker && match[1].length >= open.width && !match[2].trim()) {
        if (open.interactive) {
          const raw = lines.slice(open.line + 1, i).join('\n');
          groups.set(raw, [...(groups.get(raw) ?? []), open.line + 1]);
        }
        open = undefined;
      }
    }
    return groups;
  };
  const persisted = collect(original);
  const result: Record<number, number> = {};
  for (const [raw, lines] of collect(visible)) {
    const source = persisted.get(raw);
    // Removed duplicate examples are ambiguous: retain plain code rather than bind the wrong state.
    if (source?.length === lines.length) lines.forEach((line, index) => (result[line] = source[index]));
  }
  return result;
}
