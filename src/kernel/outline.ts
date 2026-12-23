/**
 * 文章点阵大纲的数据源（纯函数，零 DOM / React）。
 *
 * 直接从原始 Markdown 提取，而不是读渲染后的 DOM：编辑模式（CodeMirror）没有
 * 渲染标题节点，源文本是唯一共同真相；阅读模式的 DOM 标题顺序与源文本一致，
 * 组件按序映射即可。只识别顶层 ATX / setext 标题：跳过 frontmatter、代码围栏，
 * 以及列表项/引用/表格内部的标题（阅读态只收集 `.markdown-view` 的直接子标题，
 * 两侧口径必须一致，否则点阵下标与渲染标题错位）。
 */

export interface ArticleOutlineItem {
  /** 稳定 id（行号唯一）；滚动高亮与跳转都按它对齐。 */
  readonly id: string;
  /** 1 基源文本行号（CodeMirror / 渲染顺序映射用）。 */
  readonly line: number;
  /** 1..6。 */
  readonly depth: number;
  /** 去掉行内标记后的纯文本；空标题被过滤。 */
  readonly text: string;
}

const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
/** CommonMark：围栏可缩进 0~3 空格，闭合围栏必须同字符且不短于开启围栏。 */
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
/** setext 下划线：`===` 为一级、`---` 为二级（CommonMark 允许 0~3 空格缩进）。 */
const SETEXT_UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
const LIST_MARKER = /^( {0,3})([-*+]|\d{1,9}[.)])(?:[ \t]+|$)/;
const THEMATIC_BREAK = /^ {0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const BLOCK_START = /^ {0,3}(?:>|\||<|\$\$)/;

function stripClosingHashes(text: string): string {
  return text.replace(/[ \t]+#+[ \t]*$/, '').trim();
}

/** 标题里的行内 Markdown → 纯文本（只做展示与搜索用的轻量清理）。 */
function plainHeadingText(text: string): string {
  let value = text;
  // 图片/链接：保留可读文案，丢弃 URL。
  value = value.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  value = value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // wikilink：`[[目标|别名]]` → 别名，`[[目标]]` → 目标。
  value = value.replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1');
  value = value.replace(/\[\[([^\]]+)\]\]/g, '$1');
  // 行内代码 / 强调 / 删除线。
  value = value.replace(/`+([^`]*)`+/g, '$1');
  value = value.replace(/(\*\*|__)(.*?)\1/g, '$2');
  value = value.replace(/(\*|_)(.*?)\1/g, '$2');
  value = value.replace(/~~(.*?)~~/g, '$1');
  // 原始 HTML 标签不进入大纲（安全预览本身也不执行）。
  value = value.replace(/<[^>]+>/g, '');
  // 反斜杠转义。
  value = value.replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1');
  return value.trim();
}

function frontmatterEnd(lines: readonly string[]): number {
  const first = lines[0]?.replace(/^\uFEFF/, '').trim();
  if (first !== '---') return 0;
  for (let index = 1; index < lines.length; index += 1) {
    const trimmed = lines[index]?.trim();
    if (trimmed === '---' || trimmed === '...') return index + 1;
  }
  return 0;
}

/** 能作为 setext 标题文本的普通段落行：不是列表项、引用、表格、HTML、分隔线或缩进代码。 */
function isParagraphLine(line: string, indent: number): boolean {
  if (indent > 3) return false;
  if (THEMATIC_BREAK.test(line) || BLOCK_START.test(line)) return false;
  return true;
}

/** 从 Markdown 源文本提取大纲条目；空文本、只有 frontmatter 的文本返回空数组。 */
export function parseArticleOutline(text: string): readonly ArticleOutlineItem[] {
  if (typeof text !== 'string' || text === '') return [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const items: ArticleOutlineItem[] = [];
  let fence: { readonly marker: string; readonly length: number } | null = null;
  /** 当前顶层列表的标记缩进；非 null 时缩进更深的行属于列表项内部。 */
  let listIndent: number | null = null;
  /** 列表项内是否刚出现过空行：空行后的顶格正文会结束列表，不再是懒续行。 */
  let listBlank = false;
  /** 当前顶层连续段落块的首行下标（setext 标题可能跨多行）。 */
  let paragraphStart: number | null = null;

  const pushItem = (lineIndex: number, depth: number, raw: string): boolean => {
    const display = plainHeadingText(raw);
    if (display === '') return false;
    items.push({
      id: `line-${lineIndex + 1}`,
      line: lineIndex + 1,
      depth,
      text: display,
    });
    return true;
  };

  for (let index = frontmatterEnd(lines); index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (fence !== null) {
      const close = FENCE_CLOSE.exec(line);
      if (close !== null && close[1] !== undefined) {
        const marker = close[1][0] ?? '`';
        if (marker === fence.marker && close[1].length >= fence.length) fence = null;
      }
      continue;
    }

    if (line.trim() === '') {
      paragraphStart = null;
      if (listIndent !== null) listBlank = true;
      continue;
    }

    const open = FENCE_OPEN.exec(line);
    if (open !== null && open[1] !== undefined) {
      fence = { marker: open[1][0] ?? '`', length: open[1].length };
      listIndent = null;
      listBlank = false;
      paragraphStart = null;
      continue;
    }

    const indent = line.length - line.trimStart().length;
    const listMatch = LIST_MARKER.exec(line);
    const match = ATX_HEADING.exec(line);
    if (listIndent !== null) {
      // 列表项内部（续行、嵌套列表、项内标题）：渲染后挂在 li 下，不进大纲。
      if (indent > listIndent) {
        listBlank = false;
        continue;
      }
      if (listMatch !== null) {
        listIndent = indent;
        listBlank = false;
        paragraphStart = null;
        continue;
      }
      // 懒续行：列表项段落里没缩进的普通正文，仍属列表项；标题、引用、分隔线会打断列表。
      if (!listBlank && match === null && isParagraphLine(line, indent)) continue;
      listIndent = null;
      listBlank = false;
    }
    if (listMatch !== null) {
      listIndent = indent;
      listBlank = false;
      paragraphStart = null;
      continue;
    }

    if (match !== null) {
      pushItem(index, (match[1] ?? '').length, stripClosingHashes(match[2] ?? ''));
      paragraphStart = null;
      continue;
    }

    // setext 标题：下一行是 `===` / `---` 时，前面的普通段落就是标题文本。
    // 列表项 `- 项` 后紧跟的 `---` 是分隔线不是下划线；引用/表格/缩进代码同理排除。
    if (isParagraphLine(line, indent)) {
      const underline = SETEXT_UNDERLINE.exec(lines[index + 1] ?? '');
      if (underline !== null) {
        const start = paragraphStart ?? index;
        const raw = lines
          .slice(start, index + 1)
          .map((item) => item.trim())
          .join(' ');
        const mark = underline[1]?.[0] ?? '';
        if (pushItem(start, mark === '=' ? 1 : 2, raw)) {
          index += 1;
          paragraphStart = null;
          continue;
        }
      }
      if (paragraphStart === null) paragraphStart = index;
      continue;
    }
    paragraphStart = null;
  }
  return items;
}
