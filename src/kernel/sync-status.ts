import type { NoteStatus } from './note-meta';

/** 笔记与本地知识库的同步状态；只读派生，不写 frontmatter（ADR 0103）。 */
export type SyncState = 'draft' | 'pending-review' | 'synced' | 'stale' | 'syncing' | 'failed';

export interface SyncRecordSnapshot {
  status: 'published' | 'withdrawn' | 'failed';
  contentHash: string;
}

export interface SyncStateInput {
  noteStatus: NoteStatus;
  record: SyncRecordSnapshot | null;
  currentHash: string | null;
  syncing?: boolean;
  failed?: boolean;
}

/**
 * 派生同步状态：暂态优先；草稿/已撤回不入知识库；有效发布按正文哈希判已同步/已过期；
 * 已审核但无有效发布记录（含撤回）为待审核；历史 published 无记录保持已同步兼容。
 */
export function deriveSyncState(input: SyncStateInput): SyncState {
  if (input.syncing) return 'syncing';
  if (input.failed) return 'failed';
  if (
    input.noteStatus === 'draft' ||
    input.noteStatus === 'cleaned' ||
    input.noteStatus === 'withdrawn'
  ) {
    return 'draft';
  }
  if (input.record?.status === 'failed') return 'failed';
  if (input.record?.status === 'published') {
    if (input.currentHash !== null && input.currentHash !== input.record.contentHash) {
      return 'stale';
    }
    return 'synced';
  }
  if (input.noteStatus === 'published') return 'synced';
  return 'pending-review';
}

/** 「只看待同步」筛选口径：待审核、已过期与同步失败；草稿与同步中不计入。 */
export function isPendingSync(state: SyncState): boolean {
  return state === 'pending-review' || state === 'stale' || state === 'failed';
}
