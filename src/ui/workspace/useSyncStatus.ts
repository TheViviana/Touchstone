import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, SyncState } from '@kernel';
import { contentHashOf, deriveSyncState } from '@kernel';
import type { PublishPipeline, PublishRecordView } from '@services';

export type SyncPhase = 'syncing' | 'failed';

export interface SyncStatusState {
  /** 全部笔记的派生同步状态（按笔记 id）；未注入发布管线时为空对象。 */
  states: Record<string, SyncState>;
  /** 当前打开笔记的同步状态；未打开或未注入发布管线时为 null。 */
  active: SyncState | null;
  /** 发布面板开始/结束同步时更新界面暂态。 */
  mark(noteId: string, phase: SyncPhase | null): void;
}

export interface SyncStatusInput {
  publish?: PublishPipeline;
  records: Record<string, PublishRecordView>;
  notes: Note[];
  active: Note | null;
}

/**
 * 同步状态派生（ADR 0103）：只为已发布/历史已发布笔记异步计算正文 SHA-256，
 * 未算出前传 null 不误报过期；正文哈希按正文缓存，避免列表与头部重复计算。
 */
export function useSyncStatus({
  publish,
  records,
  notes,
  active,
}: SyncStatusInput): SyncStatusState {
  const [ops, setOps] = useState<Record<string, SyncPhase>>({});
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const hashCache = useRef<Map<string, string>>(new Map());

  const effective = useMemo(
    () => notes.map((note) => (active && note.id === active.id ? active : note)),
    [notes, active],
  );
  const publishedTargets = useMemo(
    () =>
      effective.filter((note) => {
        const record = records[note.id];
        return record?.status === 'published' || (!record && note.status === 'published');
      }),
    [effective, records],
  );

  useEffect(() => {
    if (!publish) return undefined;
    let cancelled = false;
    const cache = hashCache.current;
    const finish = () => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const note of publishedTargets) {
        const hash = cache.get(note.body);
        if (hash) next[note.id] = hash;
      }
      setHashes((previous) => {
        const same =
          Object.keys(next).length === Object.keys(previous).length &&
          Object.keys(next).every((id) => previous[id] === next[id]);
        return same ? previous : next;
      });
    };
    const missing = publishedTargets.filter((note) => !cache.has(note.body));
    if (missing.length === 0) {
      finish();
      return undefined;
    }
    void Promise.all(
      missing.map(async (note) => ({ body: note.body, hash: await contentHashOf(note.body) })),
    )
      .then((entries) => {
        if (cancelled) return;
        for (const entry of entries) cache.set(entry.body, entry.hash);
        finish();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [publish, publishedTargets]);

  const states = useMemo(() => {
    if (!publish) return {};
    const next: Record<string, SyncState> = {};
    for (const note of effective) {
      const record = records[note.id];
      const phase = ops[note.id];
      next[note.id] = deriveSyncState({
        noteStatus: note.status,
        record: record ? { status: record.status, contentHash: record.contentHash } : null,
        currentHash: hashes[note.id] ?? null,
        syncing: phase === 'syncing',
        failed: phase === 'failed',
      });
    }
    return next;
  }, [publish, effective, records, hashes, ops]);

  const activeState = useMemo(() => {
    if (!publish || !active) return null;
    const existing = states[active.id];
    if (existing) return existing;
    const record = records[active.id];
    const phase = ops[active.id];
    return deriveSyncState({
      noteStatus: active.status,
      record: record ? { status: record.status, contentHash: record.contentHash } : null,
      currentHash: hashes[active.id] ?? null,
      syncing: phase === 'syncing',
      failed: phase === 'failed',
    });
  }, [publish, active, states, records, hashes, ops]);

  const mark = useCallback((noteId: string, phase: SyncPhase | null) => {
    setOps((previous) => {
      if (phase === null) {
        if (!(noteId in previous)) return previous;
        const next = { ...previous };
        delete next[noteId];
        return next;
      }
      return { ...previous, [noteId]: phase };
    });
  }, []);

  return { states, active: activeState, mark };
}
