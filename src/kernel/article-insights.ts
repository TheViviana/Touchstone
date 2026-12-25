/**
 * 文章关联信息（纯函数，零 DOM / React）：右侧「文章关联」栏的数据源。
 *
 * 全部由知识索引与正文派生，不落盘：双链、二度关联、未链接提及、
 * 概念与简介都是可随时重算的只读视图。
 */
import type { Backlink, KnowledgeIndex } from './knowledge';
import { normalizeTitle, stripCode } from './markdown/links';

export type ConceptSource = 'heading' | 'emphasis' | 'frequency';

export interface ConceptRef {
  term: string;
  count: number;
  source: ConceptSource;
}

export interface MentionRef {
  noteId: string;
  title: string;
  count: number;
}

export interface RelatedNote {
  id: string;
  title: string;
  /** 二度关联的中间节点标题；没有中间节点时为空串。 */
  via: string;
}

export interface OutgoingRef {
  targetId: string;
  title: string;
  alias: string | null;
  heading: string | null;
  line: number;
}

export interface GraphNode {
  id: string;
  title: string;
  /** 0 = 当前笔记，1 = 直接关联，2 = 二度关联。 */
  ring: 0 | 1 | 2;
  /** 归一化坐标（0–100），界面直接映射到 SVG 视窗。 */
  x: number;
  y: number;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface LocalGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ArticleInsights {
  outgoing: OutgoingRef[];
  backlinks: Backlink[];
  secondDegree: RelatedNote[];
  mentions: MentionRef[];
  graph: LocalGraph;
}

const HEADING_LINE = /^\s{0,3}#{1,6}\s/;
const RULE_LINE = /^\s{0,3}(?:[-*_]\s*){3,}$/;
const FENCED_BLOCK = /^```[\s\S]*?^```/gm;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*$/gm;
const BOLD = /\*\*(?!\s)([^*\n]+?)\*\*|__(?!\s)([^_\n]+?)__/g;
const LATIN = /[\p{Script=Latin}][\p{Script=Latin}\p{N}_+#.-]{2,}/gu;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const MD_LINK = /\[([^\]]*)\]\([^)]*\)/g;
const WIKI_EMBED = /!\[\[([^[\]]+)\]\]/g;
const WIKI = /\[\[([^[\]]+)\]\]/g;
const HTML_TAG = /<[^>\n]+>/g;
const EMPHASIS = /(\*\*|__|\*|_|`)/g;
const EDGE_PUNCT =
  /^[\s"'“”‘’「」『』()（）[\]【】<>《》*_`~]+|[\s"'“”‘’「」『』()（）[\]【】<>《》*_`~]+$/g;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'you',
  'are',
  'was',
  'were',
  'will',
  'not',
  'but',
  'all',
  'any',
  'can',
  'has',
  'have',
  'had',
  'its',
  'our',
  'their',
  'they',
  'them',
  'then',
  'than',
  'when',
  'what',
  'which',
  'who',
  'how',
  'why',
  'use',
  'using',
  'used',
  'one',
  'two',
  'also',
  'may',
  'more',
  'most',
  'some',
  'such',
  'only',
  'over',
  'under',
  'out',
  'off',
  'per',
  'via',
  'http',
  'https',
  'www',
  'com',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'svg',
]);

const RANK: Record<ConceptSource, number> = { heading: 0, emphasis: 1, frequency: 2 };

function linkText(inner: string): string {
  const [beforeAlias, alias] = inner.split('|');
  return (alias || beforeAlias || '').split('#')[0]?.trim() ?? '';
}

function plainInline(text: string): string {
  return text
    .replace(IMAGE, ' ')
    .replace(MD_LINK, (_all: string, label: string) => label)
    .replace(WIKI_EMBED, (_all: string, inner: string) => linkText(inner))
    .replace(WIKI, (_all: string, inner: string) => linkText(inner))
    .replace(HTML_TAG, ' ')
    .replace(EMPHASIS, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTerm(raw: string): string {
  return raw
    .replace(MD_LINK, (_all: string, label: string) => label)
    .replace(WIKI_EMBED, (_all: string, inner: string) => linkText(inner))
    .replace(WIKI, (_all: string, inner: string) => linkText(inner))
    .replace(HTML_TAG, ' ')
    .replace(EDGE_PUNCT, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 文章简介：取第一个可读段落（跳过标题、分隔线与表格），超长截断。 */
export function articleSummary(body: string, length = 160): string {
  // 摘要只需要第一段可读文本：逐行跳过代码围栏，不对整篇长 PDF 做一遍全文 stripCode。
  let inFence = false;
  for (const raw of body.split('\n')) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const line = trimmed.replace(/`[^`\n]*`/g, ' ').trim();
    if (!line) continue;
    if (HEADING_LINE.test(line) || RULE_LINE.test(line)) continue;
    if (line.startsWith('|')) continue;
    const text = plainInline(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
    if (text.length < 2) continue;
    return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
  }
  return '';
}

export interface ConceptOptions {
  limit?: number;
  /** 拉丁词进入概念的最小出现次数；标题与加粗词不受限。 */
  minFrequency?: number;
}

/** 主要概念：小标题 → 加粗词 → 高频拉丁词，按来源与次数排序。 */
export function extractConcepts(body: string, options: ConceptOptions = {}): ConceptRef[] {
  const limit = options.limit ?? 12;
  const minFrequency = options.minFrequency ?? 3;
  const source = body.replace(FENCED_BLOCK, (value) => value.replace(/[^\n]/g, ' '));
  const entries = new Map<
    string,
    { term: string; count: number; source: ConceptSource; order: number }
  >();
  let order = 0;

  const add = (raw: string, kind: ConceptSource): void => {
    const term = cleanTerm(raw);
    if (!term || term.length > 32 || !/\p{L}/u.test(term)) return;
    const key = normalizeTitle(term);
    if (!key) return;
    const existing = entries.get(key);
    if (existing) {
      // 标题与加粗词先于高频词入表，因此来源优先级只会保持或提前。
      existing.count += 1;
      return;
    }
    entries.set(key, { term, count: 1, source: kind, order: order++ });
  };

  for (const match of source.matchAll(HEADING)) add(match[1] ?? '', 'heading');
  for (const match of source.matchAll(BOLD)) add(match[1] ?? match[2] ?? '', 'emphasis');

  const frequency = new Map<string, { term: string; count: number }>();
  for (const match of source.matchAll(LATIN)) {
    const key = match[0].toLowerCase();
    if (key.length < 3 || STOP_WORDS.has(key)) continue;
    const existing = frequency.get(key);
    if (existing) existing.count += 1;
    else frequency.set(key, { term: match[0], count: 1 });
  }
  for (const item of frequency.values()) {
    if (item.count >= minFrequency) add(item.term, 'frequency');
  }

  return [...entries.values()]
    .sort(
      (left, right) =>
        RANK[left.source] - RANK[right.source] ||
        right.count - left.count ||
        left.order - right.order,
    )
    .slice(0, limit)
    .map(({ term, count, source: kind }) => ({ term, count, source: kind }));
}

/** 无向邻接表：双链与反链同源，一次遍历即可。 */
function adjacency(index: KnowledgeIndex): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const link = (from: string, to: string) => {
    // index.edges 已排除自引用与缺失目标，这里只做建表。
    const set = map.get(from) ?? new Set<string>();
    set.add(to);
    map.set(from, set);
  };
  for (const edge of index.edges) {
    link(edge.sourceId, edge.targetId);
    link(edge.targetId, edge.sourceId);
  }
  return map;
}

/** 二度关联：与当前笔记相距两跳、且不是直接邻居的笔记。 */
export function secondDegreeNotes(
  index: KnowledgeIndex,
  noteId: string,
  limit = 12,
): RelatedNote[] {
  const adjacent = adjacency(index);
  const direct = adjacent.get(noteId) ?? new Set<string>();
  const scores = new Map<string, { count: number; via: string }>();
  for (const viaId of direct) {
    for (const next of adjacent.get(viaId) ?? []) {
      if (next === noteId || direct.has(next)) continue;
      const entry = scores.get(next);
      if (entry) entry.count += 1;
      else scores.set(next, { count: 1, via: index.byId.get(viaId)?.title ?? '' });
    }
  }
  return [...scores.entries()]
    .map(([id, value]) => ({
      id,
      title: index.byId.get(id)?.title || '未命名笔记',
      via: value.via,
    }))
    .sort(
      (left, right) =>
        scores.get(right.id)!.count - scores.get(left.id)!.count ||
        left.title.localeCompare(right.title),
    )
    .slice(0, limit);
}

/** 未链接提及：正文出现了其他笔记的标题，但没有建立双链。 */
export function unlinkedMentions(index: KnowledgeIndex, noteId: string, limit = 12): MentionRef[] {
  const note = index.byId.get(noteId);
  if (!note) return [];
  const body = stripCode(note.body).toLowerCase();
  const linked = new Set((index.outgoing.get(noteId) ?? []).map((edge) => edge.targetId));
  const result: MentionRef[] = [];
  for (const other of index.byId.values()) {
    if (other.id === noteId || linked.has(other.id)) continue;
    const title = other.title.trim();
    if (title.length < 2) continue;
    const needle = title.toLowerCase();
    if (!body.includes(needle)) continue;
    let count = 0;
    let cursor = 0;
    while (cursor <= body.length) {
      const at = body.indexOf(needle, cursor);
      if (at === -1) break;
      count += 1;
      cursor = at + needle.length;
    }
    result.push({ noteId: other.id, title, count });
  }
  return result
    .sort((left, right) => right.count - left.count || left.title.localeCompare(right.title))
    .slice(0, limit);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface GraphOptions {
  ring1?: number;
  ring2?: number;
}

/** 局部图谱：当前笔记居中，直接关联内环，二度关联外环；坐标确定性可单测。 */
export function buildLocalGraph(
  index: KnowledgeIndex,
  noteId: string,
  options: GraphOptions = {},
): LocalGraph {
  const note = index.byId.get(noteId);
  if (!note) return { nodes: [], edges: [] };
  const adjacent = adjacency(index);
  const titleOf = (id: string) => index.byId.get(id)?.title || '未命名笔记';
  const direct = [...(adjacent.get(noteId) ?? new Set<string>())]
    .sort((left, right) => titleOf(left).localeCompare(titleOf(right)))
    .slice(0, options.ring1 ?? 8);
  const second = secondDegreeNotes(index, noteId, options.ring2 ?? 10).map((item) => item.id);

  const nodes: GraphNode[] = [
    { id: noteId, title: note.title || '未命名笔记', ring: 0, x: 50, y: 50 },
  ];
  direct.forEach((id, position) => {
    const angle = -Math.PI / 2 + (position / Math.max(1, direct.length)) * Math.PI * 2;
    nodes.push({
      id,
      title: titleOf(id),
      ring: 1,
      x: round(50 + Math.cos(angle) * 30),
      y: round(50 + Math.sin(angle) * 30),
    });
  });
  second.forEach((id, position) => {
    const angle = -Math.PI / 2 + ((position + 0.5) / Math.max(1, second.length)) * Math.PI * 2;
    nodes.push({
      id,
      title: titleOf(id),
      ring: 2,
      x: round(50 + Math.cos(angle) * 40),
      y: round(50 + Math.sin(angle) * 40),
    });
  });

  const edges: GraphEdge[] = [];
  const push = (from: string, to: string) => {
    edges.push({ from, to });
  };
  for (const id of direct) push(noteId, id);
  for (const id of direct) {
    for (const peer of direct) {
      if (id >= peer) continue;
      if (adjacent.get(id)?.has(peer)) push(id, peer);
    }
  }
  for (const id of second) {
    for (const via of direct) {
      if (adjacent.get(via)?.has(id)) push(via, id);
    }
  }
  return { nodes, edges };
}

/** 右栏一次取全：出链、反链、二度关联、未链接提及与局部图谱。 */
export function buildArticleInsights(
  index: KnowledgeIndex,
  noteId: string,
  options: GraphOptions = {},
): ArticleInsights {
  const outgoing = (index.outgoing.get(noteId) ?? []).map((edge) => ({
    targetId: edge.targetId,
    title: index.byId.get(edge.targetId)?.title || '未命名笔记',
    alias: edge.alias,
    heading: edge.heading,
    line: edge.line,
  }));
  return {
    outgoing,
    backlinks: index.backlinks.get(noteId) ?? [],
    secondDegree: secondDegreeNotes(index, noteId, options.ring2 ?? 12),
    mentions: unlinkedMentions(index, noteId),
    graph: buildLocalGraph(index, noteId, options),
  };
}
