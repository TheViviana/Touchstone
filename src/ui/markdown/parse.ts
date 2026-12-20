export type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; language: string; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'table'; header: string[]; rows: string[][] }
  | { type: 'hr' };

function isTableSeparator(line: string): boolean {
  const cells = splitCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function splitCells(line: string): string[] {
  let value = line.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (const character of value) {
    if (character === '|' && !current.endsWith('\\')) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    if (character === '|' && current.endsWith('\\')) {
      current = `${current.slice(0, -1)}|`;
      continue;
    }
    current += character;
  }
  cells.push(current.trim());
  return cells;
}

function startsBlock(line: string, next: string | undefined): boolean {
  return (
    /^#{1,6}\s+/.test(line) ||
    /^```/.test(line) ||
    /^>\s?/.test(line) ||
    /^([-*]|\d+\.)\s+/.test(line) ||
    /^---+$/.test(line) ||
    (line.includes('|') && next !== undefined && isTableSeparator(next))
  );
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;
  const at = (position: number) => lines[position] ?? '';

  while (index < lines.length) {
    const line = at(index);

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const language = line.slice(3).trim();
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test(at(index))) {
        body.push(at(index));
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code', language, text: body.join('\n') });
      continue;
    }

    if (line.includes('|') && isTableSeparator(at(index + 1))) {
      const header = splitCells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && at(index).includes('|') && at(index).trim()) {
        rows.push(splitCells(at(index)));
        index += 1;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: (heading[1] ?? '').length,
        text: (heading[2] ?? '').trim(),
      });
      index += 1;
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      blocks.push({ type: 'hr' });
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const body: string[] = [];
      while (index < lines.length && /^>\s?/.test(at(index))) {
        body.push(at(index).replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push({ type: 'quote', text: body.join('\n') });
      continue;
    }

    const listMatch = /^([-*]|\d+\.)\s+/.exec(line);
    if (listMatch) {
      const ordered = /\d+\./.test(listMatch[1] ?? '');
      const items: string[] = [];
      while (index < lines.length) {
        const item = /^([-*]|\d+\.)\s+(.*)$/.exec(at(index));
        if (!item || /\d+\./.test(item[1] ?? '') !== ordered) break;
        items.push(item[2] ?? '');
        index += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index += 1;
    while (index < lines.length && at(index).trim() && !startsBlock(at(index), at(index + 1))) {
      paragraph.push(at(index).trim());
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }

  return blocks;
}
