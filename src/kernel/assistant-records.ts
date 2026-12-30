/**
 * 概念解释与对话历史的落盘契约：路径推导、上限与 JSON 校验（纯函数、零 IO）。
 * 端口只搬运不透明文本，解析与序列化都在这里完成（ADR 0048）。
 */

/** 单篇笔记的概念上限：超过后界面与落盘都只保留前 N 条。 */
export const CONCEPT_TERMS_LIMIT = 100;
/** 单个概念名的字符上限。 */
export const CONCEPT_TERM_LENGTH = 80;
/** 对话历史相对工作区的固定路径。 */
export const CHAT_HISTORY_PATH = '.touchstone/chat/sessions.json';
/** 结论检验记录相对工作区的固定路径：整份映射一个 JSON 文件（ADR 0084）。 */
export const VERDICT_RECORDS_PATH = '.touchstone/verdicts/records.json';

export interface ConceptNotesState {
  terms: string[];
  notes: Record<string, string>;
}

/** 把笔记 id 收敛成安全的单段文件名：只留字母、数字、点、下划线与连字符。 */
export function conceptFilePath(noteId: string): string {
  const safe = noteId
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^\.+/, '_')
    .slice(0, 120);
  return `concepts/${safe === '' ? 'note' : safe}.json`;
}

export function normalizeConceptTerms(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const terms: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const term = item.trim().slice(0, CONCEPT_TERM_LENGTH);
    if (term === '' || terms.includes(term)) continue;
    terms.push(term);
    if (terms.length >= CONCEPT_TERMS_LIMIT) break;
  }
  return terms;
}

/** 原型链上的键一律丢弃，避免把用户输入的 `__proto__` 写进对象原型。 */
function isSafeKey(key: string): boolean {
  return key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

function readNotes(value: unknown): Record<string, string> {
  const notes: Record<string, string> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return notes;
  for (const [term, text] of Object.entries(value as Record<string, unknown>)) {
    if (!isSafeKey(term) || typeof text !== 'string' || text.trim() === '') continue;
    notes[term] = text;
  }
  return notes;
}

function emptyConceptNotes(): ConceptNotesState {
  return { terms: [], notes: {} };
}

/** 解析 `concepts/<note-id>.json`；缺失、损坏或形状不符一律视为空，不抛错。 */
export function parseConceptNotes(raw: string | null): ConceptNotesState {
  if (!raw) return emptyConceptNotes();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyConceptNotes();
  }
  if (!parsed || typeof parsed !== 'object') return emptyConceptNotes();
  const record = parsed as { terms?: unknown; notes?: unknown };
  return { terms: normalizeConceptTerms(record.terms), notes: readNotes(record.notes) };
}

/**
 * 解析旧版 localStorage 记录：v2 有 `terms` 与 `notes`，v1 只有 `notes`。
 * 迁移时不恢复自动提取项（旧版 `removed` 列表一律忽略）。
 */
export function parseLegacyConceptNotes(raw: string | null): ConceptNotesState {
  const state = parseConceptNotes(raw);
  if (state.terms.length > 0) return state;
  return { terms: normalizeConceptTerms(Object.keys(state.notes)), notes: state.notes };
}

export function serializeConceptNotes(state: ConceptNotesState): string {
  return JSON.stringify({
    terms: normalizeConceptTerms(state.terms),
    notes: readNotes(state.notes),
  });
}
