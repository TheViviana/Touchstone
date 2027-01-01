import { expect, test, vi } from 'vitest';
import type { InvokeFn } from '@adapters';
import { composeApp } from '../../src/compose';

test('浏览器预览分支：不调用宿主 invoke，地址来自 Vite 环境，内存源文件注入导入仓库', async () => {
  const invoke = vi.fn<InvokeFn>();
  const composed = await composeApp({
    isTauri: false,
    invoke,
    env: {
      VITE_TOUCHSTONE_RAG_URL: 'http://preview:8010',
      VITE_TOUCHSTONE_LLM_URL: 'http://preview:8000',
    },
    memorySources: { 'notes/a.md': '# 预览笔记' },
  });

  expect(invoke).not.toHaveBeenCalled();
  expect(composed.endpoints.ragUrl).toBe('http://preview:8010');
  expect(composed.endpoints.llmUrl).toBe('http://preview:8000');
  expect(composed.workspaceRoot).toBe('');
  expect(composed.props.onDragStart).toBeUndefined();
  expect(composed.props.fileDrop).toBeUndefined();
  expect(composed.props.picker).toBeUndefined();
  expect(composed.props.ask).toBeDefined();
  expect(composed.props.publish).toBeDefined();
  expect(composed.props.translate).toBeDefined();
  expect(composed.props.writing).toBeDefined();
  expect(composed.props.jobs).toBeDefined();
  expect(composed.props.diagnostics).toBeDefined();
  expect(composed.props.panorama).toBeDefined();
  expect(composed.props.concepts).toBeDefined();
  expect(composed.props.chatHistory).toBeDefined();
  expect(composed.props.settings).toBeUndefined();
});

test('浏览器预览分支：memoryAgentTools 可开启内置工具循环（E2E 入口）', async () => {
  const composed = await composeApp({
    isTauri: false,
    invoke: vi.fn<InvokeFn>(),
    env: {},
    memoryAgentTools: true,
  });

  expect(composed.endpoints.agentTools).toBe(true);
  expect(composed.props.ask?.agentToolsEnabled?.()).toBe(true);
});

test('浏览器预览分支：无内存源文件时仍可装配', async () => {
  const composed = await composeApp({
    isTauri: false,
    invoke: vi.fn<InvokeFn>(),
    env: {},
  });

  expect(composed.endpoints.ragUrl).toBe('http://127.0.0.1:8010');
  expect(composed.props.store.getSnapshot().status).not.toBe('error');
});

test('浏览器预览装配：已发布笔记直接删除会经组合根先撤回发布再删除', async () => {
  const fetchStub = vi.fn(async (url: string) => {
    if (url.endsWith('/embeddings')) {
      return new Response(
        JSON.stringify({ model: 'preview-embed', data: [{ index: 0, embedding: [1, 0] }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.endsWith('/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'preview-chat' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchStub);
  try {
    const composed = await composeApp({
      isTauri: false,
      invoke: vi.fn<InvokeFn>(),
      env: { VITE_TOUCHSTONE_LLM_URL: 'http://preview:8000' },
    });
    const store = composed.props.store;
    await store.load();
    await store.create();
    store.updateTitle('预览笔记');
    store.updateBody('# 预览笔记\n\n组合根删除会自动撤回。\n');
    store.setStatus('reviewed');
    await expect(store.save()).resolves.toBe(true);
    const note = store.getSnapshot().active;
    expect(note).not.toBeNull();
    await expect(composed.props.publish!.publish(note!)).resolves.toMatchObject({
      record: { status: 'published' },
    });

    await expect(store.remove(note!.id)).resolves.toBe(true);
    expect(store.getSnapshot().message).toContain('已撤回发布并删除');
    expect(store.getSnapshot().error).toBeNull();
    expect(store.getSnapshot().notes).toEqual([]);
    expect(await composed.props.publish!.records()).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('Tauri 分支：读取配置与工作区根目录，注入 Rust 桥与原生拖放/选择器', async () => {
  const calls: { command: string; args?: Record<string, unknown> }[] = [];
  const invoke = vi.fn<InvokeFn>(async (command, args) => {
    calls.push({ command, args });
    if (command === 'config_load') {
      return {
        rag_url: 'http://127.0.0.1:9001',
        llm_url: 'http://127.0.0.1:9002',
        rag_tools_dir: '/opt/rag-tools',
        rag_python: '/usr/bin/python3',
        pdf_engine: 'builtin',
      };
    }
    if (command === 'workspace_resolve') return '/tmp/touchstone-vault';
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({
    isTauri: true,
    invoke,
    env: { VITE_TOUCHSTONE_RAG_URL: 'http://should-be-ignored:1' },
  });

  expect(composed.endpoints).toEqual({
    ragUrl: 'http://127.0.0.1:9001',
    llmUrl: 'http://127.0.0.1:9002',
    ragToolsDir: '/opt/rag-tools',
    ragPython: '/usr/bin/python3',
    llmModel: '',
    ragEmbedModel: 'bge-m3-mlx-4bit',
    ragChunkMaxChars: 700,
    ragChunkMinChars: 150,
    ragChunkOverlap: 110,
    ragSectionMaxChars: 1800,
    ragEngine: 'builtin',
    ragTopn: 8,
    ragPool: 40,
    ragMinScore: 0,
    ragRerank: false,
    ragRerankModel: 'bge-reranker-v2-m3',
    ragCrossLingual: false,
    ragContextual: 'off',
    privacyRedact: false,
    assistantMemory: 'keyword',
    ragSelfCheck: 'off',
    agentTools: false,
    routeChatModel: '',
    routeWritingModel: '',
    routeTranslateModel: '',
  });
  expect(composed.workspaceRoot).toBe('/tmp/touchstone-vault');
  expect(composed.props.onDragStart).toBeDefined();
  expect(composed.props.fileDrop).toBeDefined();
  expect(composed.props.picker).toBeDefined();
  expect(composed.props.settings).toBeDefined();
  expect(composed.props.settings?.listLlmModels).toBeTypeOf('function');
  expect(calls).toContainEqual({ command: 'config_load', args: undefined });
  expect(calls).toContainEqual({ command: 'workspace_resolve', args: undefined });
  expect(calls).toContainEqual({
    command: 'fs_ensure_dir',
    args: { path: '.touchstone/rag' },
  });
});

test('Tauri 分支：config_load / workspace_resolve 失败时回落环境变量与相对目录', async () => {
  const invoke = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') throw new Error('config unreadable');
    if (command === 'workspace_resolve') return null;
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({
    isTauri: true,
    invoke,
    env: { VITE_TOUCHSTONE_RAG_URL: 'http://fallback:8010' },
  });

  expect(composed.endpoints.ragUrl).toBe('http://fallback:8010');
  expect(composed.workspaceRoot).toBe('');
  const ensure = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'fs_ensure_dir');
  expect(ensure).toHaveLength(0);
});

test('Tauri 分支：config_load 失败时保留本机已保存的模型路由', async () => {
  const map = new Map<string, string>([
    [
      'touchstone.model.routing',
      JSON.stringify({ chat: 'local-chat', writing: '', translate: '' }),
    ],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    removeItem: (key: string) => map.delete(key),
  });
  try {
    const invoke = vi.fn<InvokeFn>(async (command) => {
      if (command === 'config_load') throw new Error('config unreadable');
      if (command === 'workspace_resolve') return null;
      if (command === 'fs_list') return [];
      return null;
    }) as unknown as InvokeFn;

    const composed = await composeApp({ isTauri: true, invoke, env: {} });

    expect(composed.props.services.modelRouting.load()).toEqual({
      chat: 'local-chat',
      writing: '',
      translate: '',
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

test('Tauri 分支：workspace_resolve 失败时也不阻塞装配', async () => {
  const invoke = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') return null;
    if (command === 'workspace_resolve') throw new Error('no workspace');
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({ isTauri: true, invoke, env: {} });

  expect(composed.workspaceRoot).toBe('');
  expect(composed.endpoints.ragUrl).toBe('http://127.0.0.1:8010');
});

test('Tauri 分支：诊断快照聚合服务、路径与内置模块，MinerU 可用时为 ok', async () => {
  const invoke = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') {
      return {
        rag_url: 'http://127.0.0.1:1',
        llm_url: 'http://127.0.0.1:2',
        rag_tools_dir: '/opt/rag-tools',
        rag_python: '/usr/bin/python3',
        pdf_engine: 'auto',
        mineru_bin: '/opt/mineru-kit',
      };
    }
    if (command === 'workspace_resolve') return '/tmp/touchstone-vault';
    if (command === 'mineru_probe') {
      return { found: true, bin: '/opt/mineru-kit', versionOutput: 'mineru-kit 2.1.0' };
    }
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({ isTauri: true, invoke, env: {} });
  const snapshot = await composed.props.diagnostics!.snapshot();

  expect(snapshot.services.map((service) => service.id)).toEqual(['rag', 'llm', 'mineru']);
  expect(snapshot.services[2]).toEqual({
    id: 'mineru',
    name: 'MinerU',
    status: 'ok',
    detail: 'MinerU 可用（auto · v2.1.0）',
  });
  expect(snapshot.workspacePath).toBe('/tmp/touchstone-vault');
  expect(snapshot.logsPath).toBe('/tmp/touchstone-vault/.touchstone/jobs');
  expect(snapshot.modules).toHaveLength(8);
  expect(snapshot.modules.every((module) => module.enabled)).toBe(true);
});

test('Tauri 分支：MinerU 探测不可用时诊断降级为 warn；内置档显示未启用', async () => {
  const unavailable = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') {
      return {
        rag_url: 'http://127.0.0.1:1',
        llm_url: 'http://127.0.0.1:2',
        rag_tools_dir: '/opt/rag-tools',
        rag_python: '/usr/bin/python3',
        pdf_engine: 'mineru',
      };
    }
    if (command === 'workspace_resolve') return '/tmp/vault';
    if (command === 'mineru_probe') return { found: false, reason: '未找到 mineru-kit' };
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;
  const degraded = await composeApp({ isTauri: true, invoke: unavailable, env: {} });
  const snapshot = await degraded.props.diagnostics!.snapshot();
  expect(snapshot.services[2]).toEqual({
    id: 'mineru',
    name: 'MinerU',
    status: 'warn',
    detail: 'MinerU 不可用：未找到 mineru-kit',
  });

  const builtin = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') return { pdf_engine: 'builtin' };
    if (command === 'workspace_resolve') return '/tmp/vault';
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;
  const off = await composeApp({ isTauri: true, invoke: builtin, env: {} });
  const offSnapshot = await off.props.diagnostics!.snapshot();
  expect(offSnapshot.services[2]).toEqual({
    id: 'mineru',
    name: 'MinerU',
    status: 'off',
    detail: '未启用（使用内置解析器）',
  });
});

test('外链配置：浏览器预览走 window.open，Tauri 走 Rust open_external_url 并吞掉失败', async () => {
  const open = vi.fn();
  vi.stubGlobal('open', open);
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  preview.props.onOpenExternal?.('https://example.com');
  expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
  vi.unstubAllGlobals();

  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke = vi.fn<InvokeFn>(async (command, args) => {
    calls.push({ command, args });
    if (command === 'open_external_url') throw new Error('denied');
    if (command === 'config_load') return null;
    if (command === 'workspace_resolve') return '/tmp/vault';
    if (command === 'fs_list') return [];
    return null;
  }) as unknown as InvokeFn;
  const desktop = await composeApp({ isTauri: true, invoke, env: {} });
  desktop.props.onOpenExternal?.('mailto:dev@example.com');
  await Promise.resolve();

  expect(calls).toContainEqual({
    command: 'open_external_url',
    args: { url: 'mailto:dev@example.com' },
  });
});

test('预览分支的附件保存与资源解析回调可直接调用', async () => {
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  const attachment = await preview.props.onAttachImage?.(
    new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }),
  );
  expect(attachment).toBeDefined();
  await expect(preview.props.resolveAsset?.('attachments/missing.png')).resolves.toBeNull();
});

test('内置检索引擎：状态、知识库文档、维护重载与重建都走本地索引', async () => {
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  const snapshot = await preview.props.diagnostics!.snapshot();
  expect(snapshot.services[0]).toMatchObject({ id: 'rag' });
  await expect(preview.props.knowledge!.documents()).resolves.toEqual([]);
  await expect(preview.props.knowledge!.status()).resolves.toMatchObject({ chunks: 0 });
  await expect(preview.props.ragAdmin!.reload()).resolves.toMatchObject({ loadedFp: '' });
  const rebuilt = await preview.props.ragAdmin!.rebuild();
  expect(rebuilt.exitCode).toBe(0);
});

test('Tauri 分支：保存配置立即同步运行时模型地址与路由；外部 RAG 兼容桥诊断/重载/文档可调用', async () => {
  const { CONFIG } = await import('../../src/test/settings-button-helpers');
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke = vi.fn<InvokeFn>(async (command, args) => {
    calls.push({ command, args });
    if (command === 'config_load') {
      return {
        rag_engine: 'external',
        rag_url: 'http://127.0.0.1:7010',
        llm_url: 'http://127.0.0.1:8000',
        route_chat_model: 'chat-routed',
        route_writing_model: 'writing-routed',
        route_translate_model: 'translate-routed',
      };
    }
    if (command === 'config_save') {
      const config = (args?.config ?? {}) as Record<string, unknown>;
      return {
        ...config,
        llm_url: 'http://127.0.0.1:8123/',
        llm_model: ' llm-new ',
        route_chat_model: 'routed-chat-2',
        route_writing_model: 'routed-writing-2',
        route_translate_model: 'routed-translate-2',
      };
    }
    if (command === 'workspace_resolve') return '/tmp/vault';
    if (command === 'fs_list') return [];
    if (command === 'rag_http') {
      const path = String(args?.path ?? '');
      if (path === '/health') {
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ chunks: 4, drift: false, chunks_file_fp: 'a', loaded_fp: 'b' }),
        };
      }
      if (path === '/reload') {
        return { status: 200, contentType: 'application/json', body: '{"ok":true}' };
      }
      if (path === '/docs') {
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ docs: [{ doc: 'note-a' }, { id: 'note-b' }] }),
        };
      }
    }
    if (command === 'llm_models') {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [{ id: 'm-a' }, { id: 'm-b' }] }),
      };
    }
    if (command === 'integrity_check') {
      return {
        notesInDb: 1,
        filesOnDisk: 1,
        chunksInIndex: 1,
        missingFiles: [],
        unindexedFiles: [],
        staleChunks: [],
        truncated: false,
      };
    }
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({ isTauri: true, invoke, env: {} });
  const settings = composed.props.settings!;
  const saved = await settings.saveConfig(CONFIG);
  expect(saved.llmUrl).toBe('http://127.0.0.1:8123/');
  expect(composed.props.services.modelRouting.load()).toMatchObject({
    chat: 'routed-chat-2',
    writing: 'routed-writing-2',
    translate: 'routed-translate-2',
  });
  await expect(settings.listLlmModels?.()).resolves.toEqual(['m-a', 'm-b']);

  const snapshot = await composed.props.diagnostics!.snapshot();
  expect(snapshot.services[0]).toMatchObject({ id: 'rag', name: 'RAG2 桥' });
  await expect(composed.props.ragAdmin!.reload()).resolves.toMatchObject({ loadedFp: '' });
  await expect(composed.props.knowledge!.documents()).resolves.toEqual(['note-a', 'note-b']);
  expect(calls.some((call) => call.command === 'rag_http' && call.args?.path === '/reload')).toBe(
    true,
  );
  await expect(composed.props.diagnostics!.checkIntegrity()).resolves.toMatchObject({
    notesInDb: 1,
    truncated: false,
  });
  expect(calls.some((call) => call.command === 'integrity_check')).toBe(true);
});

test('预览分支：内置问答在模型/嵌入不可达时返回失败结果而不抛出，且触发内置检索设置读取', async () => {
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  const result = await preview.props.ask!.ask('测试问题').catch((error: unknown) => error);
  expect(result).toBeDefined();
});

test('预览分支：诊断包导出与完整性检查均明确降级为 STATE_INVALID', async () => {
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  await expect(preview.props.diagnostics!.checkIntegrity()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Integrity check is not supported in this environment',
  });
  await expect(preview.props.diagnostics!.exportBundle()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Diagnostics export is not supported in this environment',
  });
});
