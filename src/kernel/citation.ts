/** 片段在正文中的偏移；`end` 为排他下标，便于直接做切分与高亮。 */
export interface SnippetLocation {
  start: number;
  end: number;
}

/** 匹配前剔除的 Markdown 标记：强调、行内代码、删除线与表格竖线。 */
const MARKERS = new Set(['*', '_', '`', '~', '|', '\\']);
/** 只看片段前 80 字：长片段不必逐字对齐，够准即可，也避免整段不匹配导致定位失败。 */
const SNIPPET_LIMIT = 80;

interface Normalized {
  text: string;
  /** 归一化后的每个字符在原文中的下标，用于把命中位置还原成原文偏移。 */
  offset: number[];
}

/** 去空白、去标记并统一小写，同时记录每个字符的原文下标。 */
function normalize(raw: string): Normalized {
  const chars: string[] = [];
  const offset: number[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index] as string;
    if (/\s/.test(char) || MARKERS.has(char)) continue;
    chars.push(char.toLowerCase());
    offset.push(index);
  }
  return { text: chars.join(''), offset };
}

/**
 * 在正文中定位 RAG 引用片段：忽略空白与 Markdown 标记，只匹配片段前 80 字。
 * 返回 `null` 表示没有定位到——调用方必须展示原始摘录，不能静默吞掉。
 */
export function locateSnippet(body: string, snippet: string): SnippetLocation | null {
  const needle = normalize(snippet).text.slice(0, SNIPPET_LIMIT);
  if (needle.length === 0) return null;

  const haystack = normalize(body);
  const at = haystack.text.indexOf(needle);
  if (at === -1) return null;

  const start = haystack.offset[at];
  const last = haystack.offset[at + needle.length - 1];
  if (start === undefined || last === undefined) return null;
  return { start, end: last + 1 };
}
