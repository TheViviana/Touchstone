export type DiffLineKind = 'add' | 'remove' | 'context' | 'gap';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export interface LineDiff {
  lines: DiffLine[];
  additions: number;
  removals: number;
  /** 原件或产出过长、或差异行超出展示上限时置真。 */
  truncated: boolean;
}

/** 单侧最多参与比对的行数，避免 LCS 的 O(n²) 内存失控。 */
const MAX_LINES = 600;
/** 单次最多展示的差异行数，其余交给完整渲染。 */
const MAX_OUTPUT_LINES = 240;
/** 每处变更保留的上下文行数。 */
const CONTEXT = 2;

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
};

function decodeEntities(value: string): string {
  return value.replace(
    /&(?:nbsp|amp|lt|gt|quot|#39|mdash|ndash|hellip);/g,
    (entity) => HTML_ENTITIES[entity] ?? entity,
  );
}

function normalizeLine(value: string): string {
  return value.replace(/[ \t\u00a0]+/g, ' ').trim();
}

/** HTML 先按块级闭合标签切行再剥标签，避免整页压成一行、差异全变成删除加新增。 */
function htmlLines(text: string): string[] {
  return decodeEntities(
    text
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(
        /<\/(?:p|div|li|ul|ol|h[1-6]|tr|table|blockquote|section|article|pre|figure|figcaption)>/gi,
        '\n',
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map(normalizeLine)
    .filter((line) => line !== '');
}

/** Markdown 保留原始语法行，只归一空白并去空行：Setext→ATX、列表符号、围栏规范化都算差异。 */
function markdownLines(text: string): string[] {
  return text
    .replace(/^---\n[\s\S]*?\n---\n?/, '')
    .split('\n')
    .map(normalizeLine)
    .filter((line) => line !== '');
}

/** 把原件与产出投影成同一口径的纯文本行；未知格式按 Markdown 处理。 */
export function plainLines(text: string, kind: string): string[] {
  return kind === 'html' ? htmlLines(text) : markdownLines(text);
}

function lcsOps(before: string[], after: string[]): DiffLine[] {
  const cols = after.length + 1;
  const dp = new Int32Array((before.length + 1) * cols);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      dp[i * cols + j] =
        before[i] === after[j]
          ? (dp[(i + 1) * cols + j + 1] ?? 0) + 1
          : Math.max(dp[(i + 1) * cols + j] ?? 0, dp[i * cols + j + 1] ?? 0);
    }
  }

  const ops: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      ops.push({ kind: 'context', text: before[i] ?? '' });
      i += 1;
      j += 1;
    } else if ((dp[(i + 1) * cols + j] ?? 0) >= (dp[i * cols + j + 1] ?? 0)) {
      ops.push({ kind: 'remove', text: before[i] ?? '' });
      i += 1;
    } else {
      ops.push({ kind: 'add', text: after[j] ?? '' });
      j += 1;
    }
  }
  while (i < before.length) {
    ops.push({ kind: 'remove', text: before[i] ?? '' });
    i += 1;
  }
  while (j < after.length) {
    ops.push({ kind: 'add', text: after[j] ?? '' });
    j += 1;
  }
  return ops;
}

/** 只保留变更行与少量上下文；相距较远的差异用 gap 行标记省略。 */
function keepChanged(ops: DiffLine[]): DiffLine[] {
  const keep = new Array<boolean>(ops.length).fill(false);
  ops.forEach((op, index) => {
    if (op.kind === 'context') return;
    const start = Math.max(0, index - CONTEXT);
    const end = Math.min(ops.length - 1, index + CONTEXT);
    for (let cursor = start; cursor <= end; cursor += 1) keep[cursor] = true;
  });

  const lines: DiffLine[] = [];
  let last = -1;
  for (let index = 0; index < ops.length; index += 1) {
    if (!keep[index]) continue;
    if (last >= 0 && index > last + 1) lines.push({ kind: 'gap', text: '⋯' });
    lines.push(ops[index] ?? { kind: 'context', text: '' });
    last = index;
    if (lines.length >= MAX_OUTPUT_LINES) break;
  }
  return lines;
}

/** 行级差异：仅返回变更行与上下文，完整内容交给「编辑与完整渲染」。 */
export function diffText(beforeText: string, afterText: string, kind: string): LineDiff {
  const before = plainLines(beforeText, kind);
  const after = plainLines(afterText, kind);
  const overLimit = before.length > MAX_LINES || after.length > MAX_LINES;
  const ops = lcsOps(before.slice(0, MAX_LINES), after.slice(0, MAX_LINES));
  let additions = 0;
  let removals = 0;
  for (const op of ops) {
    if (op.kind === 'add') additions += 1;
    if (op.kind === 'remove') removals += 1;
  }

  if (additions === 0 && removals === 0) {
    return { lines: [], additions, removals, truncated: overLimit };
  }

  const lines = keepChanged(ops);
  return {
    lines,
    additions,
    removals,
    truncated: overLimit || lines.length >= MAX_OUTPUT_LINES,
  };
}
