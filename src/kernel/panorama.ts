import { TouchstoneError } from './errors';
import { extractWikiLinks, normalizeTitle, stripCode } from './markdown';
import { extractJsonObject } from './structured';

/** 全景快照契约（一·纯逻辑，ADR 0035）：事实节点只来自已发布笔记，节点必带 note_id。 */
export const PANORAMA_VERSION = 1 as const;
export const MAX_SUMMARY_CHARS = 160;

export type PanoramaOrigin = 'fact' | 'inferred';

export interface PanoramaNode {
  readonly id: string;
  readonly noteId: string;
  readonly title: string;
  readonly tags: readonly string[];
  readonly summary: string;
  readonly origin: 'fact';
}

export interface PanoramaEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly kind: 'wiki-link' | 'inferred';
  readonly origin: PanoramaOrigin;
  readonly label: string;
}

export interface PanoramaInference {
  readonly text: string;
  readonly noteIds: readonly string[];
  readonly origin: 'inferred';
}

export interface PanoramaSnapshot {
  readonly version: typeof PANORAMA_VERSION;
  readonly projectId: string;
  readonly generatedAt: string;
  readonly modelUsed: boolean;
  readonly nodes: readonly PanoramaNode[];
  readonly edges: readonly PanoramaEdge[];
  readonly inferences: readonly PanoramaInference[];
  readonly warnings: readonly string[];
}

export interface PanoramaSourceNote {
  readonly noteId: string;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
}

export interface PanoramaInferenceInput {
  readonly statements: readonly { readonly text: string; readonly noteIds: readonly string[] }[];
  readonly relations: readonly {
    readonly fromNoteId: string;
    readonly toNoteId: string;
    readonly label: string;
  }[];
}

export interface PanoramaDiff {
  readonly initial: boolean;
  readonly addedNodes: readonly string[];
  readonly removedNodes: readonly string[];
  readonly changedNodes: readonly string[];
  readonly addedEdges: readonly string[];
  readonly removedEdges: readonly string[];
  readonly changedEdges: readonly string[];
  readonly addedInferences: readonly string[];
  readonly removedInferences: readonly string[];
  readonly empty: boolean;
}

const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const MAX_PROJECT_ID_CHARS = 48;

export function isSafeProjectId(projectId: string): boolean {
  return projectId.length <= MAX_PROJECT_ID_CHARS && PROJECT_ID_PATTERN.test(projectId);
}

export function assertProjectId(projectId: string): string {
  if (!isSafeProjectId(projectId)) {
    throw new TouchstoneError('STATE_INVALID', `Invalid project id: ${projectId}`);
  }
  return projectId;
}

export function panoramaPaths(projectId: string): { json: string; markdown: string } {
  const safe = assertProjectId(projectId);
  return {
    json: `projects/${safe}/panorama.json`,
    markdown: `projects/${safe}/panorama.md`,
  };
}

export function nodeIdOf(noteId: string): string {
  return `note:${noteId}`;
}

function mermaidId(noteId: string): string {
  return `n_${noteId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

/** 摘要只取正文第一段可读纯文本（跳过标题、分隔线、代码），截断 160 字。 */
export function summarizeBody(body: string): string {
  const text = stripCode(body);
  for (const rawLine of text.split('\n')) {
    let line = rawLine.trim();
    if (line === '' || /^#{1,6}\s/.test(line) || /^[-*_]{3,}$/.test(line)) continue;
    line = line.replace(/^>\s*/, '').replace(/^[-*+]\s+/, '');
    line = line
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(
        /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
        (_match: string, target: string, alias?: string) =>
          alias && alias.trim() !== '' ? alias : target,
      );
    line = line
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (line === '') continue;
    return line.length > MAX_SUMMARY_CHARS ? `${line.slice(0, MAX_SUMMARY_CHARS)}…` : line;
  }
  return '';
}

function edgeKey(from: string, to: string, kind: string): string {
  return `${from}->${to}:${kind}`;
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/**
 * 生成全景快照：节点全部来自已发布笔记（必带 noteId），双链为事实边；
 * 模型推断只以带 note_id 引用的推断陈述与推断边出现，未知引用丢弃并记 warning。
 */
export function buildPanoramaSnapshot(input: {
  readonly projectId: string;
  readonly generatedAt: string;
  readonly notes: readonly PanoramaSourceNote[];
  readonly inference?: PanoramaInferenceInput;
  readonly modelUsed?: boolean;
  readonly warnings?: readonly string[];
}): PanoramaSnapshot {
  const projectId = assertProjectId(input.projectId);
  const notes = [...input.notes].sort((left, right) => left.noteId.localeCompare(right.noteId));
  const warnings = [...(input.warnings ?? [])];
  const nodes: PanoramaNode[] = notes.map((note) => ({
    id: nodeIdOf(note.noteId),
    noteId: note.noteId,
    title: note.title,
    tags: uniqueStrings(note.tags),
    summary: summarizeBody(note.body),
    origin: 'fact',
  }));
  const knownNoteIds = new Set(notes.map((note) => note.noteId));
  const titleToNoteId = new Map<string, string>();
  for (const note of notes) {
    titleToNoteId.set(normalizeTitle(note.title), note.noteId);
  }

  const edges = new Map<string, PanoramaEdge>();
  for (const note of notes) {
    for (const link of extractWikiLinks(note.body)) {
      const targetNoteId = titleToNoteId.get(normalizeTitle(link.target));
      if (!targetNoteId || targetNoteId === note.noteId) continue;
      const from = nodeIdOf(note.noteId);
      const to = nodeIdOf(targetNoteId);
      const id = edgeKey(from, to, 'wiki-link');
      if (edges.has(id)) continue;
      edges.set(id, {
        id,
        from,
        to,
        kind: 'wiki-link',
        origin: 'fact',
        label: link.heading ? `双链 · ${link.heading}` : '双链',
      });
    }
  }

  const inferences: PanoramaInference[] = [];
  const seenInferenceTexts = new Set<string>();
  for (const statement of input.inference?.statements ?? []) {
    const text = statement.text.trim();
    const cited = uniqueStrings(statement.noteIds.filter((id) => knownNoteIds.has(id)));
    if (text === '' || cited.length === 0) {
      if (text !== '') warnings.push(`推断陈述缺少有效 note_id，已忽略：${text.slice(0, 24)}`);
      continue;
    }
    if (seenInferenceTexts.has(text)) continue;
    seenInferenceTexts.add(text);
    inferences.push({ text, noteIds: cited, origin: 'inferred' });
  }
  for (const relation of input.inference?.relations ?? []) {
    const label = relation.label.trim() || '推断关联';
    if (
      !knownNoteIds.has(relation.fromNoteId) ||
      !knownNoteIds.has(relation.toNoteId) ||
      relation.fromNoteId === relation.toNoteId
    ) {
      warnings.push(
        `推断关系引用了未知笔记，已忽略：${relation.fromNoteId} -> ${relation.toNoteId}`,
      );
      continue;
    }
    const from = nodeIdOf(relation.fromNoteId);
    const to = nodeIdOf(relation.toNoteId);
    const id = edgeKey(from, to, 'inferred');
    if (edges.has(id)) continue;
    edges.set(id, { id, from, to, kind: 'inferred', origin: 'inferred', label });
  }

  return {
    version: PANORAMA_VERSION,
    projectId,
    generatedAt: input.generatedAt,
    modelUsed: input.modelUsed ?? false,
    nodes,
    edges: [...edges.values()],
    inferences,
    warnings: uniqueStrings(warnings),
  };
}

/** 解析模型返回的 JSON（允许 ```json 围栏）；整体非法抛错，单条非法跳过并记 warning。 */
export function parsePanoramaInference(raw: string): {
  input: PanoramaInferenceInput;
  warnings: string[];
} {
  const record = extractJsonObject(raw);
  if (!record) {
    // 区分「整体不是合法 JSON」与「是合法 JSON 但不是对象」，保持既有错误文案语义。
    const body = raw
      .trim()
      .replace(/^```[a-zA-Z]*\s*/, '')
      .replace(/```\s*$/, '');
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new TouchstoneError('STATE_INVALID', 'Model output is not valid JSON');
    }
    throw new TouchstoneError(
      'STATE_INVALID',
      Array.isArray(parsed)
        ? 'Model output is not a JSON object'
        : 'Model output is not valid JSON',
    );
  }
  const warnings: string[] = [];
  const statements: { text: string; noteIds: string[] }[] = [];
  if (record.statements !== undefined && !Array.isArray(record.statements)) {
    warnings.push('模型输出 statements 不是数组，已忽略');
  }
  for (const item of Array.isArray(record.statements) ? record.statements : []) {
    const entry = item as { text?: unknown; noteIds?: unknown } | null;
    const text = typeof entry?.text === 'string' ? entry.text : '';
    const noteIds = Array.isArray(entry?.noteIds)
      ? entry.noteIds.filter((id): id is string => typeof id === 'string')
      : [];
    if (text.trim() === '' || noteIds.length === 0) {
      warnings.push('模型输出存在缺少 text 或 noteIds 的推断陈述，已忽略');
      continue;
    }
    statements.push({ text, noteIds });
  }
  const relations: { fromNoteId: string; toNoteId: string; label: string }[] = [];
  if (record.relations !== undefined && !Array.isArray(record.relations)) {
    warnings.push('模型输出 relations 不是数组，已忽略');
  }
  for (const item of Array.isArray(record.relations) ? record.relations : []) {
    const entry = item as { fromNoteId?: unknown; toNoteId?: unknown; label?: unknown } | null;
    const fromNoteId = typeof entry?.fromNoteId === 'string' ? entry.fromNoteId : '';
    const toNoteId = typeof entry?.toNoteId === 'string' ? entry.toNoteId : '';
    const label =
      typeof entry?.label === 'string' && entry.label.trim() !== '' ? entry.label : '推断关联';
    if (fromNoteId === '' || toNoteId === '') {
      warnings.push('模型输出存在缺少节点引用的推断关系，已忽略');
      continue;
    }
    relations.push({ fromNoteId, toNoteId, label });
  }
  return { input: { statements, relations }, warnings };
}

function safeLabel(text: string): string {
  return text.replace(/"/g, "'").replace(/\s+/g, ' ').trim();
}

/** 渲染全景文档：结构图（mermaid）+ 知识库事实节点 + 模型推断（分开标注，逐条带 note_id）。 */
export function renderPanoramaMarkdown(snapshot: PanoramaSnapshot): string {
  const nodeNoteId = new Map(snapshot.nodes.map((node) => [node.id, node.noteId]));
  const inferredEdges = snapshot.edges.filter((edge) => edge.origin === 'inferred');
  const lines: string[] = [];
  lines.push(`# 项目全景：${snapshot.projectId}`, '');
  lines.push(`- 生成时间：${snapshot.generatedAt}`);
  lines.push(`- 来源：已发布笔记 ${snapshot.nodes.length} 篇`);
  lines.push(`- 知识库事实节点：${snapshot.nodes.length}`);
  lines.push(
    `- 模型推断：${
      snapshot.modelUsed
        ? `${snapshot.inferences.length} 条陈述、${inferredEdges.length} 条关系`
        : '未启用'
    }`,
    '',
  );
  lines.push('## 结构图', '', '```mermaid', 'graph TD');
  for (const node of snapshot.nodes) {
    lines.push(`  ${mermaidId(node.noteId)}["${safeLabel(node.title)}"]`);
  }
  for (const edge of snapshot.edges) {
    const fromNote = nodeNoteId.get(edge.from);
    const toNote = nodeNoteId.get(edge.to);
    if (!fromNote || !toNote) continue;
    const arrow = edge.origin === 'inferred' ? '-.->' : '-->';
    const label = edge.origin === 'inferred' ? `推断：${edge.label}` : edge.label;
    lines.push(`  ${mermaidId(fromNote)} ${arrow}|${safeLabel(label)}| ${mermaidId(toNote)}`);
  }
  lines.push('```', '');
  lines.push('## 知识库事实', '');
  if (snapshot.nodes.length === 0) lines.push('（暂无已发布笔记）', '');
  for (const node of snapshot.nodes) {
    lines.push(`### ${node.title}`, '');
    lines.push(`- note_id：\`${node.noteId}\``);
    lines.push(`- 标签：${node.tags.length > 0 ? node.tags.join('、') : '无'}`);
    lines.push(`- 摘要：${node.summary || '（无正文摘要）'}`, '');
  }
  lines.push('## 模型推断（非知识库事实）', '');
  if (!snapshot.modelUsed) {
    lines.push('未启用模型推断，以上全部为知识库事实。', '');
  } else if (snapshot.inferences.length === 0 && inferredEdges.length === 0) {
    lines.push('模型未给出可验证的推断。', '');
  }
  for (const inference of snapshot.inferences) {
    const cited = inference.noteIds.map((id) => `\`${id}\``).join('、');
    lines.push(`- [推断] ${inference.text}（note_id：${cited}）`);
  }
  for (const edge of inferredEdges) {
    const fromNote = nodeNoteId.get(edge.from);
    const toNote = nodeNoteId.get(edge.to);
    if (!fromNote || !toNote) continue;
    lines.push(
      `- [推断关系] ${fromNote} → ${toNote}：${edge.label}（note_id：\`${fromNote}\`、\`${toNote}\`）`,
    );
  }
  if (snapshot.warnings.length > 0) {
    lines.push('', '## 跳过与警告', '');
    for (const warning of snapshot.warnings) lines.push(`- ${warning}`);
  }
  lines.push('');
  return lines.join('\n');
}

function edgeSignature(edge: PanoramaEdge): string {
  return `${edge.kind}|${edge.origin}|${edge.label}`;
}

function inferenceSignature(inference: PanoramaInference): string {
  return `${inference.text}|${inference.noteIds.join(',')}`;
}

/** 对比两次全景快照：节点按 noteId、边按 from→to、推断按文本+引用，用于重跑后的差异展示。 */
export function diffPanorama(
  previous: PanoramaSnapshot | null,
  next: PanoramaSnapshot,
): PanoramaDiff {
  if (!previous) {
    return {
      initial: true,
      addedNodes: next.nodes.map((node) => node.noteId),
      removedNodes: [],
      changedNodes: [],
      addedEdges: next.edges.map((edge) => edge.id),
      removedEdges: [],
      changedEdges: [],
      addedInferences: next.inferences.map((item) => item.text),
      removedInferences: [],
      empty: false,
    };
  }
  const prevNodes = new Map(previous.nodes.map((node) => [node.noteId, node]));
  const nextNodes = new Map(next.nodes.map((node) => [node.noteId, node]));
  const addedNodes = [...nextNodes.keys()].filter((id) => !prevNodes.has(id));
  const removedNodes = [...prevNodes.keys()].filter((id) => !nextNodes.has(id));
  const changedNodes = [...nextNodes.keys()].filter((id) => {
    const before = prevNodes.get(id);
    const after = nextNodes.get(id);
    if (!before || !after) return false;
    return (
      before.title !== after.title ||
      before.summary !== after.summary ||
      before.tags.join('\u0000') !== after.tags.join('\u0000')
    );
  });

  const pairKey = (edge: PanoramaEdge): string => `${edge.from}->${edge.to}`;
  const prevEdges = new Map(previous.edges.map((edge) => [pairKey(edge), edge]));
  const nextEdges = new Map(next.edges.map((edge) => [pairKey(edge), edge]));
  const addedEdges = [...nextEdges.keys()].filter((key) => !prevEdges.has(key));
  const removedEdges = [...prevEdges.keys()].filter((key) => !nextEdges.has(key));
  const changedEdges = [...nextEdges.keys()].filter((key) => {
    const before = prevEdges.get(key);
    const after = nextEdges.get(key);
    return (
      before !== undefined && after !== undefined && edgeSignature(before) !== edgeSignature(after)
    );
  });

  const prevInferences = new Map(
    previous.inferences.map((item) => [inferenceSignature(item), item]),
  );
  const nextInferences = new Map(next.inferences.map((item) => [inferenceSignature(item), item]));
  const addedInferences = [...nextInferences.values()]
    .filter((item) => !prevInferences.has(inferenceSignature(item)))
    .map((item) => item.text);
  const removedInferences = [...prevInferences.values()]
    .filter((item) => !nextInferences.has(inferenceSignature(item)))
    .map((item) => item.text);

  const empty =
    addedNodes.length +
      removedNodes.length +
      changedNodes.length +
      addedEdges.length +
      removedEdges.length +
      changedEdges.length +
      addedInferences.length +
      removedInferences.length ===
    0;
  return {
    initial: false,
    addedNodes,
    removedNodes,
    changedNodes,
    addedEdges,
    removedEdges,
    changedEdges,
    addedInferences,
    removedInferences,
    empty,
  };
}

export function serializePanoramaSnapshot(snapshot: PanoramaSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** 解析落盘快照；版本不符、节点缺少 note_id 或字段缺失时返回 null（视为无快照）。 */
export function parsePanoramaSnapshot(raw: string): PanoramaSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const value = parsed as Partial<PanoramaSnapshot>;
  if (value.version !== PANORAMA_VERSION) return null;
  if (typeof value.projectId !== 'string' || typeof value.generatedAt !== 'string') return null;
  if (typeof value.modelUsed !== 'boolean') return null;
  if (
    !Array.isArray(value.nodes) ||
    !Array.isArray(value.edges) ||
    !Array.isArray(value.inferences)
  ) {
    return null;
  }
  if (!isStringArray(value.warnings)) return null;
  for (const node of value.nodes) {
    if (
      typeof node !== 'object' ||
      node === null ||
      typeof node.id !== 'string' ||
      typeof node.noteId !== 'string' ||
      node.noteId === '' ||
      typeof node.title !== 'string' ||
      typeof node.summary !== 'string' ||
      node.origin !== 'fact' ||
      !isStringArray(node.tags)
    ) {
      return null;
    }
  }
  for (const edge of value.edges) {
    if (
      typeof edge !== 'object' ||
      edge === null ||
      typeof edge.id !== 'string' ||
      typeof edge.from !== 'string' ||
      typeof edge.to !== 'string' ||
      typeof edge.label !== 'string' ||
      (edge.kind !== 'wiki-link' && edge.kind !== 'inferred') ||
      (edge.origin !== 'fact' && edge.origin !== 'inferred')
    ) {
      return null;
    }
  }
  for (const item of value.inferences) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof item.text !== 'string' ||
      !isStringArray(item.noteIds) ||
      item.noteIds.length === 0 ||
      item.origin !== 'inferred'
    ) {
      return null;
    }
  }
  return value as PanoramaSnapshot;
}
