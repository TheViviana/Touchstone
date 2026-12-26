import { describe, expect, test } from 'vitest';
import { chunkIdFor, fnv1a64 } from './hash';
import {
  buildManifest,
  chunkConfigFingerprint,
  planIncrementalRebuild,
  validateManifest,
} from './manifest';
import { toRebuildSummary } from './report';
import { DEFAULT_CHUNK_OPTIONS } from './types';
import type { RagChunk, RagManifest } from './types';

function sample(text: string, ordinal = 0, title = '笔记.md'): RagChunk {
  return {
    id: chunkIdFor('doc-1', ordinal, text),
    docId: 'doc-1',
    noteId: 'note-1',
    title,
    section: '未分节',
    text,
    start: 0,
    end: text.length,
    ordinal,
    hash: fnv1a64(text),
  };
}

describe('manifest 与增量重建计划', () => {
  const chunk = sample('内容', 0);
  const manifest = buildManifest({
    model: 'm',
    dim: 4,
    fingerprint: 'fp',
    builtAt: '2026-12-24T00:00:00.000Z',
    chunks: [chunk],
    docs: [
      {
        docId: 'doc-1',
        noteId: 'note-1',
        title: 'a',
        contentHash: 'h1',
        chunks: 1,
        tombstone: false,
      },
      { docId: 'doc-2', noteId: null, title: 'b', contentHash: 'h2', chunks: 0, tombstone: true },
    ],
  });

  test('构建 manifest 并校验通过', () => {
    expect(manifest.chunkCount).toBe(1);
    expect(manifest.docCount).toBe(1);
    expect(validateManifest(manifest)).toEqual({ ok: true, errors: [] });
  });

  test('校验拒绝非法结构并指出错误', () => {
    expect(validateManifest(null).ok).toBe(false);
    const bad = {
      version: 2,
      indexVersion: '',
      model: '',
      builtAt: '',
      fingerprint: '',
      dim: -1,
      chunkCount: 2.5,
      docCount: -1,
      docs: [
        null,
        { docId: '', title: 1, contentHash: 1, chunks: -1, tombstone: 'no' },
        { docId: 'd', title: 't', contentHash: 'h', chunks: 0, tombstone: false },
      ],
    };
    const result = validateManifest(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(5);
    expect(validateManifest({ ...manifest, docs: 'nope' }).ok).toBe(false);
    expect(validateManifest({ ...manifest, chunkCount: 9 }).errors.join()).toContain('chunkCount');
    expect(validateManifest({ ...manifest, docCount: 9 }).errors.join()).toContain('docCount');
  });

  test('增量计划：模型/维度变化触发全量，否则按 contentHash 增量并墓碑化消失文档', () => {
    const previous: RagManifest = manifest;
    const full = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'other',
      dim: 4,
    });
    expect(full.fullRebuild).toBe(true);
    expect(full.rebuildDocIds).toEqual(['doc-1']);
    expect(full.tombstoned).toEqual(['doc-1', 'doc-2']);

    const first = planIncrementalRebuild({
      previous: null,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'm',
      dim: null,
    });
    expect(first.fullRebuild).toBe(true);
    expect(first.tombstoned).toEqual([]);

    const incremental = planIncrementalRebuild({
      previous,
      currentDocs: [
        { docId: 'doc-1', contentHash: 'h1' },
        { docId: 'doc-3', contentHash: 'h3' },
      ],
      model: 'm',
      dim: 4,
    });
    expect(incremental.fullRebuild).toBe(false);
    expect(incremental.rebuildDocIds).toEqual(['doc-3']);
    expect(incremental.tombstoned).toEqual([]);

    const removed = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'm',
      dim: null,
    });
    expect(removed.rebuildDocIds).toEqual([]);
    expect(removed.tombstoned).toEqual([]);
  });

  test('增量计划：标题变化与切块配置变化都必须重建，不能复用旧块', () => {
    const previous: RagManifest = {
      ...manifest,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    };

    const renamed = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: '新标题' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    });
    expect(renamed.fullRebuild).toBe(false);
    expect(renamed.rebuildDocIds).toEqual(['doc-1']);

    const rechunked = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: 'a' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint({ ...DEFAULT_CHUNK_OPTIONS, maxChars: 400 }),
    });
    expect(rechunked.fullRebuild).toBe(true);

    // 旧 manifest 没有切块配置指纹时也要全量重建一次。
    const legacy = planIncrementalRebuild({
      previous: { ...manifest },
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: 'a' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    });
    expect(legacy.fullRebuild).toBe(true);
  });

  test('重建摘要翻译：只接受有限数值与布尔，解析失败返回 null', () => {
    expect(toRebuildSummary('{"chunks":3,"dim":4,"fullRebuild":true}')).toEqual({
      chunks: 3,
      dim: 4,
      fullRebuild: true,
    });
    expect(toRebuildSummary({ chunks: Number.NaN, docs: 2 })).toEqual({ docs: 2 });
    expect(toRebuildSummary('not json')).toBeNull();
    expect(toRebuildSummary('[]')).toBeNull();
    expect(toRebuildSummary(null)).toBeNull();
    expect(toRebuildSummary({ note: '无关字段' })).toBeNull();
  });
});
