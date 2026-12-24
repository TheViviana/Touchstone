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
  expect(composed.props.settings).toBeUndefined();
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
  });
  expect(composed.workspaceRoot).toBe('/tmp/touchstone-vault');
  expect(composed.props.onDragStart).toBeDefined();
  expect(composed.props.fileDrop).toBeDefined();
  expect(composed.props.picker).toBeDefined();
  expect(composed.props.settings).toBeDefined();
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
