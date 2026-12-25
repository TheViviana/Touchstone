import { createMemoryNoteRepository } from '@adapters';
import type { FsPort, InvokeFn, ServiceEndpoints } from '@adapters';
import { buildManifest, chunkConfigFingerprint } from '@kernel';
import type { RagIndexStatus } from '@kernel';
import type { ChatPreferencesStore, WorkspaceStore } from '@services';
import { expect, test } from 'vitest';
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

function stackInput(invoke: InvokeFn, fs: FsPort) {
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
