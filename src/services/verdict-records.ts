/**
 * 结论检验记录：记录每次支持/证伪/待验证的判定理由、证据引用、时间与正文指纹（ADR 0084）。
 * 桌面端与浏览器预览都以工作区文件（`.touchstone/verdicts/records.json`）为真相，
 * 首次载入把旧 localStorage 键 `touchstone.verdicts.v1` 迁移到文件并清掉旧键。
 */
import type { KeyValueStore, VerdictRecordStore } from '@ports';
import {
  ANNOTATIONS_MAX,
  DEFAULT_LOCALE,
  TouchstoneError,
  appendVerdictHistory,
  cleanAnnotationInput,
  isRecord,
  parseEvidenceLines,
  sanitizeAnnotations,
  sanitizeEvidenceList,
  sanitizeVerdictHistory,
  translate,
} from '@kernel';
import type {
  Locale,
  Verdict,
  VerdictAnnotation,
  VerdictAnnotationInput,
  VerdictEvidence,
  VerdictHistoryEntry,
  VerdictSnapshot,
} from '@kernel';
import { createLocalStore, readRawValue, removeRawValue } from './local-store';

export interface VerdictRecord {
  readonly noteId: string;
  readonly verdict: Verdict;
  readonly reason: string;
  /** 结构化证据条目（文本唯一真源，解析出 kind/ref/locator 便于回跳；旧版纯文本在读取时自动迁移）。 */
  readonly evidence: VerdictEvidence[];
  /** 句级标注（ADR 0088 方案 B）：对正文中具体句子的支持/证伪/待验证判断。 */
  readonly annotations: VerdictAnnotation[];
  /** 结论记录历史时间线（ADR 0089）：按时间正序保留最近 50 条变化摘要。 */
  readonly history: VerdictHistoryEntry[];
  readonly updatedAt: string;
  /** 记录保存时笔记正文的 fnv1a64 指纹；正文变化后界面据此提示记录可能已过期。旧记录缺省。 */
  readonly noteHash?: string;
}

export type VerdictMap = Record<string, VerdictRecord>;

export interface VerdictSaveInput {
  noteId: string;
  verdict: Verdict;
  reason: string;
  evidence: readonly string[];
  updatedAt?: string;
  noteHash?: string;
}

export interface VerdictRecords {
  subscribe(listener: () => void): () => void;
  all(): VerdictMap;
  get(noteId: string): VerdictRecord | null;
  /** 写入内存并等待落盘；写失败会回滚该条并抛出，调用方就地提示重试。 */
  save(input: VerdictSaveInput, locale?: Locale): Promise<VerdictRecord>;
  /** 追加一条句级标注；笔记尚无结论记录时用 noteVerdict 作为主判定创建骨架，写失败回滚并抛出。 */
  saveAnnotation(
    noteId: string,
    input: VerdictAnnotationInput,
    noteVerdict?: Verdict,
    locale?: Locale,
  ): Promise<VerdictRecord>;
  /** 删除一条句级标注；找不到记录或标注时抛出 STATE_INVALID，写失败回滚并抛出。 */
  removeAnnotation(noteId: string, annotationId: string, locale?: Locale): Promise<VerdictRecord>;
  /** 删除笔记时清掉其结论记录；返回是否确有记录被删除，写盘失败会抛出。 */
  remove(noteId: string): Promise<boolean>;
  /** 等待首次载入与旧 KV 迁移完成。 */
  ready(): Promise<void>;
  /** 等待已排队写盘结束（测试与退出前使用）。 */
  flush(): Promise<void>;
}

export interface VerdictRecordsOptions {
  /** 工作区文件存储（compose 注入）；缺省时退回旧 localStorage 键（测试与预览兼容）。 */
  recordStore?: VerdictRecordStore;
}

const LEGACY_KEY = 'touchstone.verdicts.v1';
const REASON_MAX = 1000;
const NOTE_HASH_PATTERN = /^[0-9a-f]{16}$/;

/** 原型链上的键一律丢弃，避免手改的 JSON 把 `__proto__` 写进对象原型。 */
function isSafeKey(key: string): boolean {
  return key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

function sanitizeReason(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, REASON_MAX) : '';
}

function normalizeNoteHash(value: unknown): string | undefined {
  return typeof value === 'string' && NOTE_HASH_PATTERN.test(value) ? value : undefined;
}

function sanitizeRecord(noteId: string, raw: unknown): VerdictRecord {
  const item = isRecord(raw) ? raw : {};
  const verdict: Verdict =
    item.verdict === 'supported' || item.verdict === 'refuted' ? item.verdict : 'open';
  const record: VerdictRecord = {
    noteId,
    verdict,
    reason: sanitizeReason(item.reason),
    evidence: sanitizeEvidenceList(item.evidence),
    annotations: sanitizeAnnotations(item.annotations),
    history: sanitizeVerdictHistory(item.history),
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
  };
  const noteHash = normalizeNoteHash(item.noteHash);
  return noteHash ? { ...record, noteHash } : record;
}

export function parseVerdictMap(value: unknown): VerdictMap {
  if (!isRecord(value)) return {};
  const result: VerdictMap = {};
  for (const [noteId, item] of Object.entries(value)) {
    if (!isSafeKey(noteId)) continue;
    result[noteId] = sanitizeRecord(noteId, item);
  }
  return result;
}

function parseVerdictText(raw: string | null): VerdictMap {
  if (!raw) return {};
  try {
    return parseVerdictMap(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

function serializeVerdictMap(map: VerdictMap): string {
  return JSON.stringify(map);
}

function snapshotOf(record: VerdictRecord | null): VerdictSnapshot | null {
  if (!record) return null;
  return {
    verdict: record.verdict,
    reason: record.reason,
    evidence: record.evidence,
    annotationCount: record.annotations.length,
  };
}

function buildRecord(
  input: VerdictSaveInput,
  previous?: VerdictRecord,
  locale: Locale = DEFAULT_LOCALE,
): VerdictRecord {
  const updatedAt = input.updatedAt ?? new Date().toISOString();
  const verdict = input.verdict;
  const reason = sanitizeReason(input.reason);
  const evidence = parseEvidenceLines(input.evidence);
  const annotations = previous?.annotations ?? [];
  const history = appendVerdictHistory(
    previous?.history ?? [],
    snapshotOf(previous ?? null),
    { verdict, reason, evidence, annotationCount: annotations.length },
    updatedAt,
    locale,
  );
  const record: VerdictRecord = {
    noteId: input.noteId,
    verdict,
    reason,
    evidence,
    annotations,
    history,
    updatedAt,
  };
  const noteHash = normalizeNoteHash(input.noteHash);
  return noteHash ? { ...record, noteHash } : record;
}

function newAnnotationId(): string {
  const uuid =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `ann-${uuid}`;
}

function buildAnnotationRecord(
  noteId: string,
  input: VerdictAnnotationInput,
  noteVerdict: Verdict | undefined,
  previous: VerdictRecord | undefined,
  now: string,
  locale: Locale = DEFAULT_LOCALE,
): VerdictRecord {
  const clean = cleanAnnotationInput(input);
  if (!clean) {
    throw new TouchstoneError(
      'STATE_INVALID',
      translate(locale, 'service.verdict.annotationEmpty'),
    );
  }
  if (previous && previous.annotations.length >= ANNOTATIONS_MAX) {
    throw new TouchstoneError(
      'STATE_INVALID',
      translate(locale, 'service.verdict.annotationLimit', { max: ANNOTATIONS_MAX }),
    );
  }
  const existing: VerdictRecord = previous ?? {
    noteId,
    verdict: noteVerdict ?? 'open',
    reason: '',
    evidence: [],
    annotations: [],
    history: [],
    updatedAt: now,
  };
  const annotation: VerdictAnnotation = {
    id: newAnnotationId(),
    ...clean,
    createdAt: now,
    updatedAt: now,
  };
  const annotations = [...existing.annotations, annotation];
  const history = appendVerdictHistory(
    existing.history,
    snapshotOf(previous ?? null),
    {
      verdict: existing.verdict,
      reason: existing.reason,
      evidence: existing.evidence,
      annotationCount: annotations.length,
    },
    now,
    locale,
  );
  return { ...existing, annotations, history, updatedAt: now };
}

function buildAnnotationRemoval(
  noteId: string,
  annotationId: string,
  previous: VerdictRecord | undefined,
  now: string,
  locale: Locale = DEFAULT_LOCALE,
): VerdictRecord {
  if (!previous) {
    throw new TouchstoneError(
      'STATE_INVALID',
      translate(locale, 'service.verdict.annotationRecordMissing'),
    );
  }
  if (!previous.annotations.some((item) => item.id === annotationId)) {
    throw new TouchstoneError(
      'STATE_INVALID',
      translate(locale, 'service.verdict.annotationMissing'),
    );
  }
  const annotations = previous.annotations.filter((item) => item.id !== annotationId);
  const history = appendVerdictHistory(
    previous.history,
    snapshotOf(previous),
    {
      verdict: previous.verdict,
      reason: previous.reason,
      evidence: previous.evidence,
      annotationCount: annotations.length,
    },
    now,
    locale,
  );
  return { ...previous, noteId, annotations, history, updatedAt: now };
}

/** 工作区文件为真相的模式：内存快照 + 串行写盘，失败回滚并抛出。 */
function createRecordBackedVerdictRecords(
  backend: KeyValueStore,
  recordStore: VerdictRecordStore,
): VerdictRecords {
  const listeners = new Set<() => void>();
  let state: VerdictMap = {};
  let writeChain: Promise<void> = Promise.resolve();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  const persist = (next: VerdictMap): Promise<void> => {
    const raw = serializeVerdictMap(next);
    const run = (): Promise<void> => recordStore.save(raw);
    const task = writeChain.then(run, run);
    writeChain = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };
  const readyPromise = (async () => {
    let raw: string | null;
    try {
      raw = await recordStore.load();
    } catch {
      raw = null;
    }
    if (raw !== null) {
      state = parseVerdictText(raw);
      notify();
      return;
    }
    const legacy = parseVerdictText(readRawValue(backend, LEGACY_KEY));
    if (Object.keys(legacy).length > 0) {
      state = legacy;
      try {
        await recordStore.save(serializeVerdictMap(state));
        removeRawValue(backend, LEGACY_KEY);
      } catch {
        // 写工作区文件失败：保留旧键与内存值，下次启动再试，不丢用户记录。
      }
    }
    notify();
  })();

  const commit = async (
    record: VerdictRecord,
    previous: VerdictRecord | undefined,
  ): Promise<VerdictRecord> => {
    const next = { ...state, [record.noteId]: record };
    state = next;
    notify();
    try {
      await persist(next);
      return record;
    } catch (error) {
      // 只在内存里仍是本次写入时才回滚，避免覆盖并发写入或删除后的新状态。
      if (state[record.noteId] === record) {
        const reverted = { ...state };
        if (previous) reverted[record.noteId] = previous;
        else delete reverted[record.noteId];
        state = reverted;
        notify();
      }
      throw error;
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    all() {
      return state;
    },
    get(noteId) {
      return Object.prototype.hasOwnProperty.call(state, noteId) ? (state[noteId] ?? null) : null;
    },
    async save(input, locale = DEFAULT_LOCALE) {
      await readyPromise;
      const previous = state[input.noteId];
      return commit(buildRecord(input, previous, locale), previous);
    },
    async saveAnnotation(noteId, input, noteVerdict, locale = DEFAULT_LOCALE) {
      await readyPromise;
      const previous = state[noteId];
      const record = buildAnnotationRecord(
        noteId,
        input,
        noteVerdict,
        previous,
        new Date().toISOString(),
        locale,
      );
      return commit(record, previous);
    },
    async removeAnnotation(noteId, annotationId, locale = DEFAULT_LOCALE) {
      await readyPromise;
      const previous = state[noteId];
      const record = buildAnnotationRemoval(
        noteId,
        annotationId,
        previous,
        new Date().toISOString(),
        locale,
      );
      return commit(record, previous);
    },
    async remove(noteId) {
      await readyPromise;
      if (!Object.prototype.hasOwnProperty.call(state, noteId)) return false;
      const previous = state;
      const next = { ...state };
      delete next[noteId];
      state = next;
      notify();
      try {
        await persist(next);
        return true;
      } catch (error) {
        if (state === next) {
          state = previous;
          notify();
        }
        throw error;
      }
    },
    async ready() {
      await readyPromise;
    },
    async flush() {
      await readyPromise;
      await writeChain;
    },
  };
}

/** 兼容旧路径（测试/预览壳未注入工作区记录端口时）：仍写旧 localStorage 键。 */
function createLegacyVerdictRecords(backend: KeyValueStore): VerdictRecords {
  const localStore = createLocalStore<VerdictMap>(
    backend,
    LEGACY_KEY,
    () => ({}),
    (value) => parseVerdictMap(value),
  );
  return {
    subscribe: localStore.subscribe,
    all() {
      return localStore.get();
    },
    get(noteId) {
      const map = localStore.get();
      return Object.prototype.hasOwnProperty.call(map, noteId) ? (map[noteId] ?? null) : null;
    },
    async save(input, locale = DEFAULT_LOCALE) {
      const current = localStore.get();
      const previous = Object.prototype.hasOwnProperty.call(current, input.noteId)
        ? current[input.noteId]
        : undefined;
      const record = buildRecord(input, previous, locale);
      localStore.update((map) => ({ ...map, [record.noteId]: record }));
      return record;
    },
    async saveAnnotation(noteId, input, noteVerdict, locale = DEFAULT_LOCALE) {
      const current = localStore.get();
      const previous = Object.prototype.hasOwnProperty.call(current, noteId)
        ? current[noteId]
        : undefined;
      const record = buildAnnotationRecord(
        noteId,
        input,
        noteVerdict,
        previous,
        new Date().toISOString(),
        locale,
      );
      localStore.update((map) => ({ ...map, [record.noteId]: record }));
      return record;
    },
    async removeAnnotation(noteId, annotationId, locale = DEFAULT_LOCALE) {
      const current = localStore.get();
      const previous = Object.prototype.hasOwnProperty.call(current, noteId)
        ? current[noteId]
        : undefined;
      const record = buildAnnotationRemoval(
        noteId,
        annotationId,
        previous,
        new Date().toISOString(),
        locale,
      );
      localStore.update((map) => ({ ...map, [record.noteId]: record }));
      return record;
    },
    async remove(noteId) {
      const current = localStore.get();
      if (!Object.prototype.hasOwnProperty.call(current, noteId)) return false;
      localStore.update((existing) => {
        const next = { ...existing };
        delete next[noteId];
        return next;
      });
      return true;
    },
    async ready() {},
    async flush() {},
  };
}

export function createVerdictRecords(
  backend: KeyValueStore,
  options: VerdictRecordsOptions = {},
): VerdictRecords {
  return options.recordStore
    ? createRecordBackedVerdictRecords(backend, options.recordStore)
    : createLegacyVerdictRecords(backend);
}
