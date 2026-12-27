import { expect, test } from 'vitest';
import { createKernelKeywordIndex, createMemoryVectorIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort } from '@ports';
import { createRetrievalService } from './retrieval-service';

// REG-035：中文 query + 英文 chunk + 中文 chunk 的合成索引，跨语言候选可被召回且同语言相对顺序不变。
test('REG-035 跨脚本候选可被召回，不改变同语言候选相对顺序与 topK 文档语义', async () => {
  const makeDoc = (docId: string, title: string, text: string): RagChunk[] =>
    chunkDocument({ docId, noteId: docId, title, text, minChars: 1, overlap: 0 });
  const chunks: RagChunk[] = [
    ...makeDoc('doc-cn-a', '备份脚本.md', '# 测试\n\n测试目录是否存在可以用 test 命令检查。'),
    ...makeDoc('doc-cn-b', '恢复演练.md', '# 演练\n\n测试目录是否存在后再执行恢复。'),
    ...makeDoc(
      'doc-en',
      'shell.md',
      '# Shell\n\nHow to test whether a directory exists with test -d.',
    ),
  ];
  const docs: RagManifestDoc[] = [
    {
      docId: 'doc-cn-a',
      noteId: 'doc-cn-a',
      title: '备份脚本.md',
      contentHash: 'a',
      chunks: 1,
      tombstone: false,
    },
    {
      docId: 'doc-cn-b',
      noteId: 'doc-cn-b',
      title: '恢复演练.md',
      contentHash: 'b',
      chunks: 1,
      tombstone: false,
    },
    {
      docId: 'doc-en',
      noteId: 'doc-en',
      title: 'shell.md',
      contentHash: 'c',
      chunks: 1,
      tombstone: false,
    },
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: 3,
      docCount: 3,
      builtAt: 't',
      fingerprint: '',
      docs,
    },
    chunks,
    // 英文块向量最高，中文两块较低但保持 a > b 的相对顺序。
    vectors: Float32Array.from([0.6, 0.8, 0.5, 0.866, 0.98, 0.199]),
  });
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [1, 0]), model: 'm', dim: 2 };
    },
  };
  const service = createRetrievalService({
    embedding,
    vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => ({
      topK: 3,
      pool: 10,
      minScore: 0,
      rerank: false,
      rankMode: 'fast',
      budgetChars: 5000,
      maxSubQueries: 3,
    }),
  });
  const outcome = await service.search('如何测试目录是否存在');
  const docsHit = outcome.hits.map((hit) => hit.doc);
  expect(docsHit).toContain('shell.md');
  expect(new Set(docsHit).size).toBe(docsHit.length);
  const cnOrder = docsHit.filter((doc) => doc === '备份脚本.md' || doc === '恢复演练.md');
  expect(cnOrder).toEqual(['备份脚本.md', '恢复演练.md']);
});
