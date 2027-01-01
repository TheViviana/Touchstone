import { createMemoryNoteRepository } from '@adapters';
import type { FetchLike, FsPort, InvokeFn, ServiceEndpoints } from '@adapters';
import type { Note } from '@kernel';
import type { ImportStore } from '@ports';
import { buildManifest, chunkConfigFingerprint } from '@kernel';
import type { RagIndexStatus } from '@kernel';
import type { ChatPreferencesStore, WorkspaceStore } from '@services';
import { expect, test, vi } from 'vitest';
import { buildRagStack } from './compose-rag';

const clock = { now: () => '2026-12-25T10:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };
const endpoints: ServiceEndpoints = {
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'test-embed',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'test-rerank',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

function createFakeFs(initial: Record<string, string | Uint8Array>) {
  const files = new Map<string, string | Uint8Array>(Object.entries(initial));
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const fs: FsPort = {
    readText: async (path) => {
      const value = files.get(path);
      if (value === undefined) throw new Error(`missing ${path}`);
      return typeof value === 'string' ? value : decoder.decode(value);
    },
    readBytes: async (path) => {
      const value = files.get(path);
      if (value === undefined) throw new Error(`missing ${path}`);
      return typeof value === 'string' ? encoder.encode(value) : value;
    },
    writeAtomic: async (path, contents) => {
      files.set(path, contents);
      return { hash: 'h', bytes: contents.length };
    },
    writeBytes: async (path, bytes) => {
      files.set(path, bytes);
      return { hash: 'h', bytes: bytes.length };
    },
    list: async (dir) => {
      const prefix = `${dir}/`;
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        if (!rest.includes('/')) names.add(rest);
      }
      return [...names].sort().map((name) => ({
        name,
        path: `${dir}/${name}`,
        kind: 'file' as const,
        size: 0,
      }));
    },
    stat: async (path) => {
      const isFile = files.has(path);
      const isDir = [...files.keys()].some((key) => key.startsWith(`${path}/`));
      return { exists: isFile || isDir, isFile, isDir, size: 0, path };
    },
    moveFile: async (from, to) => {
      const value = files.get(from);
      if (value === undefined) return false;
      files.delete(from);
      files.set(to, value);
      return true;
    },
    moveToTrash: async (path) => {
      files.delete(path);
      return `.touchstone/trash/${path}`;
    },
    hashFile: async () => 'h',
  };
  return { fs, files, readJson: (path: string) => JSON.parse(String(files.get(path))) };
}

function status(loadedFp = 'fp-reloaded'): RagIndexStatus {
  return {
    chunks: 0,
    dim: 1,
    indexVersion: '1',
    model: 'test-embed',
    builtAt: clock.now(),
    docCount: 0,
    drift: false,
    loadedFp,
    chunksFileFp: loadedFp,
    strategy: 'builtin-bm25-vector-rrf',
    lastError: null,
    loadMs: 0,
  };
}

function setup(initial: Record<string, string | Uint8Array>) {
  const fake = createFakeFs(initial);
  const calls: string[] = [];
  const invoke: InvokeFn = async (command) => {
    calls.push(command);
    if (command === 'rag_index_commit') {
      for (const name of ['manifest.json', 'chunks.jsonl', 'vectors.bin']) {
        const value = fake.files.get(`.touchstone/index.staging/${name}`);
        if (value !== undefined) fake.files.set(`.touchstone/index/${name}`, value);
      }
      return status();
    }
    if (command === 'rag_index_reload') return status();
    if (command === 'fs_ensure_dir') return true;
    return null;
  };
  return { ...fake, calls, invoke };
}

function stackInput(invoke: InvokeFn, fs: FsPort | null) {
  return {
    invoke,
    fs,
    endpoints,
    clock,
    ids,
    repository: createMemoryNoteRepository([], clock),
    workspace: { load: async () => undefined } as unknown as WorkspaceStore,
    workspaceRoot: '/tmp/vault',
    ragOutFile: 'chunks.jsonl',
    fetchOptions: {},
    runtimeConfig: { llmUrl: endpoints.llmUrl, llmModel: '' },
    chatPreferences: { load: () => ({}) } as unknown as ChatPreferencesStore,
    promptContext: () => ({}),
  };
}

test('启动时清理索引中已不存在的文档（含旧墓碑），重建后知识库不再显示', async () => {
  const chunkConfig = chunkConfigFingerprint({
    maxChars: endpoints.ragChunkMaxChars,
    minChars: endpoints.ragChunkMinChars,
    overlap: endpoints.ragChunkOverlap,
    sectionMaxChars: endpoints.ragSectionMaxChars,
  });
  const staleManifest = buildManifest({
    model: endpoints.ragEmbedModel,
    dim: 1,
    fingerprint: 'old-fp',
    builtAt: clock.now(),
    chunks: [],
    docs: [
      {
        docId: 'kb-ghost',
        noteId: 'note-ghost',
        title: '已删除文章.md',
        contentHash: 'h',
        chunks: 0,
        tombstone: true,
      },
    ],
    chunkConfig,
  });
  const { fs, readJson, calls, invoke } = setup({
    '.touchstone/index/manifest.json': JSON.stringify(staleManifest),
    '.touchstone/index/chunks.jsonl': '',
    '.touchstone/index/vectors.bin': new Uint8Array(),
  });

  const stack = await buildRagStack(stackInput(invoke, fs));

  expect(calls).toContain('rag_index_commit');
  expect(calls).toContain('rag_index_reload');
  expect(readJson('.touchstone/index/manifest.json').docs).toEqual([]);
  expect(await stack.knowledge.documents()).toEqual([]);

  // 启动对账失败不应阻断启动，且必须留下可见告警，不能静默吞掉。
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const failing = setup({
    '.touchstone/index/manifest.json': JSON.stringify(staleManifest),
    '.touchstone/index/chunks.jsonl': '',
    '.touchstone/index/vectors.bin': new Uint8Array(),
  });
  const failingInvoke: InvokeFn = async (command) => {
    if (command === 'rag_index_commit') throw new Error('索引提交失败');
    return failing.invoke(command);
  };
  const degraded = await buildRagStack(stackInput(failingInvoke, failing.fs));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('启动索引对账失败'), expect.anything());
  expect(await degraded.knowledge.documents()).toEqual([]);
  warn.mockRestore();
});

test('索引与发布文档一致时启动不触发重建；显式 syncIndex 可清理被移除的文档', async () => {
  const emptyManifest = buildManifest({
    model: endpoints.ragEmbedModel,
    dim: 0,
    fingerprint: 'clean-fp',
    builtAt: clock.now(),
    chunks: [],
    docs: [],
  });
  const { fs, readJson, calls, invoke } = setup({
    '.touchstone/index/manifest.json': JSON.stringify(emptyManifest),
    '.touchstone/index/chunks.jsonl': '',
    '.touchstone/index/vectors.bin': new Uint8Array(),
    'custom-documents/kb-old.json': JSON.stringify({
      title: '旧文章.md',
      pageContent: '# 旧文章\n\n正文',
      url: 'touchstone://note/note-old',
    }),
  });

  const stack = await buildRagStack(stackInput(invoke, fs));
  expect(calls).not.toContain('rag_index_commit');

  await fs.moveToTrash('custom-documents/kb-old.json');
  await stack.syncIndex();

  expect(calls).toContain('rag_index_commit');
  expect(readJson('.touchstone/index/manifest.json').docs).toEqual([]);
  expect(await stack.knowledge.documents()).toEqual([]);
});

const invokeNoop: InvokeFn = async () => null;

test('agent_tools 打开时对话走工具循环：检索/读取/清单/引用与草稿写入 staging', async () => {
  const note: Note = {
    id: 'note-a',
    title: '世界人权宣言.md',
    status: 'published',
    verdict: 'supported',
    tags: [],
    source: { kind: 'markdown', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: 'kb-a',
      publishedTitle: '世界人权宣言.md',
      publishedAt: clock.now(),
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '人人生而自由，在尊严和权利上一律平等。',
  };
  const repository = createMemoryNoteRepository([note], clock);
  const urls: string[] = [];
  const json = (body: unknown): Response =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  const fetch: FetchLike = async (input, init) => {
    const url = String(input);
    urls.push(url);
    if (url.endsWith('/search')) {
      return json({
        hits: [
          {
            doc: '世界人权宣言.md',
            chunk_id: 'c1',
            text: '人人生而自由',
            section: '序言',
            rr_score: 0.9,
          },
        ],
      });
    }
    if (url.endsWith('/v1/models')) {
      return json({ data: [{ id: 'm' }] });
    }
    if (url.endsWith('/v1/chat/completions')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages?: Array<{ role?: string }>;
      };
      if (body.messages?.some((message) => message.role === 'tool')) {
        return json({ model: 'm', choices: [{ message: { content: '根据检索结果回答 [1]' } }] });
      }
      return json({
        model: 'm',
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'c1',
                  type: 'function',
                  function: { name: 'search_notes', arguments: '{"query":"自由","topK":2}' },
                },
                {
                  id: 'c2',
                  type: 'function',
                  function: {
                    name: 'read_passage',
                    arguments: '{"noteId":"note-a","offset":0,"length":4}',
                  },
                },
                {
                  id: 'c3',
                  type: 'function',
                  function: { name: 'read_passage', arguments: '{"noteId":"missing"}' },
                },
                {
                  id: 'c4',
                  type: 'function',
                  function: { name: 'list_published', arguments: '{}' },
                },
              ],
            },
          },
        ],
      });
    }
    return new Response('unexpected', { status: 500 });
  };
  const staged: Note[] = [];
  const importStore = {
    writeStaging: async (draft: Note) => {
      staged.push(draft);
      return { hash: 'h' };
    },
  } as unknown as ImportStore;
  const stack = await buildRagStack({
    ...stackInput(invokeNoop, null),
    endpoints: { ...endpoints, ragEngine: 'external' },
    repository,
    fetchOptions: { fetch },
    runtimeConfig: { llmUrl: endpoints.llmUrl, llmModel: '', agentTools: true },
    importStore,
  });
  const events: Array<{ id: string; status: string; result?: string; error?: string }> = [];
  const deltas: string[] = [];
  const answer = await stack.ask.stream('自由是什么？', {
    onToolEvent: (event) => events.push({ ...event }),
    onDelta: (text) => deltas.push(text),
  });
  expect(answer.answer).toBe('根据检索结果回答 [1]');
  expect(deltas).toEqual(['根据检索结果回答 [1]']);
  expect(answer.citations).toHaveLength(1);
  expect(answer.citations[0]).toMatchObject({ doc: '世界人权宣言.md', noteId: 'note-a' });
  const last = (id: string) => events.filter((event) => event.id === id).at(-1);
  expect(last('c1')).toMatchObject({ status: 'done', result: '检索命中 1 条：世界人权宣言.md' });
  expect(last('c2')).toMatchObject({ status: 'done' });
  expect(last('c2')?.result).toContain('读取《世界人权宣言.md》4 字');
  expect(last('c3')).toMatchObject({ status: 'error', error: '未找到笔记：missing' });
  expect(last('c4')).toMatchObject({ status: 'done', result: '已发布文档 0 篇' });
  expect(urls.some((url) => url.endsWith('/search'))).toBe(true);

  const draft = await stack.ask.confirmDraft?.({
    callId: 'p1',
    title: '草稿标题',
    markdown: '# 草稿正文',
  });
  expect(draft).toMatchObject({ ok: true, title: '草稿标题' });
  expect(staged).toHaveLength(1);
  expect(staged[0]).toMatchObject({ status: 'draft', title: '草稿标题', body: '# 草稿正文' });
});
