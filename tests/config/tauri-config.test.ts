import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { expect, test, vi } from 'vitest';
import type { InvokeFn } from '../../src/adapters';
import { composeApp } from '../../src/compose';
import { readAppCss } from './styles-source';

const root = process.cwd();
const config = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const capability = JSON.parse(
  readFileSync(join(root, 'src-tauri/capabilities/default.json'), 'utf8'),
);

test('窗口走 Overlay 标题栏，交通灯 18/18 与顶栏卡 21px 中线对齐', () => {
  const windowConfig = config.app.windows[0];
  expect(windowConfig.titleBarStyle).toBe('Overlay');
  expect(windowConfig.hiddenTitle).toBe(true);
  // 壳层缝 3px + 卡高 36px → 中线 21pt；灯顶 15pt；macOS 再叠加约 8pt 内边距，故配置 23。
  expect(windowConfig.trafficLightPosition).toEqual({ x: 18, y: 23 });
  expect(windowConfig.decorations).toBe(true);
  expect(windowConfig.title).toBe('砚 Touchstone');
  expect(windowConfig.minWidth).toBe(1024);
  expect(windowConfig.minHeight).toBe(680);
});

test('顶栏拖拽显式申请 startDragging 权限', () => {
  expect(capability.permissions).toContain('core:window:allow-start-dragging');
});

test('没有使用 -webkit-app-region 拖拽', () => {
  const css = readAppCss();
  expect(css).not.toContain('-webkit-app-region');
});

test('打包登记四套图标，且磁盘上都有对应文件', () => {
  const icons: string[] = config.bundle.icon;
  expect(icons).toContain('icons/icon.icns');
  expect(icons).toContain('icons/icon.ico');
  expect(icons).toContain('icons/128x128@2x.png');
  for (const icon of icons) {
    expect(existsSync(join(root, 'src-tauri', icon))).toBe(true);
  }
});

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const isSource =
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.includes('.test.');
    if (entry.isDirectory()) files.push(...sourceFiles(full));
    else if (isSource) files.push(full);
  }
  return files;
}

/** 浏览器预览（无 Tauri 宿主）保留的原生 fetch 回落：仅允许 HTTP 适配器出现。 */
const FETCH_FALLBACK_ALLOWED = new Set([
  'src/adapters/rag/rag2.ts',
  'src/adapters/rag/builtin/embedding.ts',
  'src/adapters/rag/builtin/rerank.ts',
  'src/adapters/llm/omlx.ts',
  'src/adapters/http/media.ts',
  'src/adapters/translate/online.ts',
  // 隐私网关只包装各出网适配器的 fetch，浏览器预览才回落到 globalThis.fetch。
  'src/adapters/llm/egress-guard.ts',
]);

function connectDirective(csp: string): string[] {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('connect-src '));
  return directive === undefined ? [] : directive.split(/\s+/).slice(1);
}

function directiveOf(csp: string, name: string): string[] {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
  return directive === undefined ? [] : directive.split(/\s+/).slice(1);
}

/**
 * `img-src` 是唯一放宽的取源指令（`docs/02-MODULES.md` 三、10）：笔记正文里的远端图片要能显示，
 * 其余取源指令仍为最小集。允许集合固定在这里，增删必须同时改文档。
 */
test('CSP img-src 只放行本地资源与 http(s) 远端图片', () => {
  const csp: string = config.app.security.csp;
  expect(directiveOf(csp, 'img-src').sort()).toEqual(
    ["'self'", 'asset:', 'http://asset.localhost', 'blob:', 'data:', 'https:', 'http:'].sort(),
  );
  expect(directiveOf(csp, 'script-src')).toEqual(["'self'"]);
  expect(directiveOf(csp, 'object-src')).toEqual(["'none'"]);
  expect(directiveOf(csp, 'frame-ancestors')).toEqual(["'none'"]);
});

/**
 * 桌面端出网整体下沉 Rust（ADR 0028）：`connect-src` 只留 IPC 自身的两种形态，
 * 不再给可配置的 `rag_url` / `llm_url` 或翻译端点在 CSP 里开洞。
 */
test('CSP connect-src 收敛为 IPC 自身，WebView 不再直连外部 HTTP', () => {
  const csp: string = config.app.security.csp;
  expect(typeof csp).toBe('string');
  expect(csp).toContain("default-src 'self'");
  expect(connectDirective(csp)).toEqual(["'self'", 'ipc:', 'http://ipc.localhost']);
});

test('WebView 源码不直接调用 fetch，只有 HTTP 适配器保留浏览器预览回落', () => {
  const violations: string[] = [];
  for (const file of sourceFiles(join(root, 'src'))) {
    const rel = relative(root, file).split(sep).join('/');
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      const directCall = /(?:^|[^.\w])fetch\s*\(/.test(trimmed);
      const globalFetch = /\b(?:globalThis|window)\.fetch\b/.test(trimmed);
      if ((directCall || globalFetch) && !FETCH_FALLBACK_ALLOWED.has(rel)) {
        violations.push(`${rel}: ${trimmed}`);
      }
    }
  }
  expect(violations).toEqual([]);
});

test('组合根工厂在桌面端装配 Rust HTTP 桥：出网走 invoke，不碰全局 fetch', async () => {
  const fetchSpy = vi.fn(() => Promise.reject(new Error('global fetch must not be used')));
  vi.stubGlobal('fetch', fetchSpy);
  const calls: string[] = [];
  const invoke = vi.fn<InvokeFn>(async (command) => {
    calls.push(command);
    if (command === 'config_load') return { rag_engine: 'external', rag_url: 'http://127.0.0.1:9' };
    if (command === 'workspace_resolve') return '/tmp/vault';
    if (command === 'rag_http') {
      return { status: 200, contentType: 'application/json', body: '{"chunks":1}' };
    }
    return null;
  }) as unknown as InvokeFn;

  const composed = await composeApp({ isTauri: true, invoke, env: {} });
  await composed.props.diagnostics!.snapshot();

  expect(fetchSpy).not.toHaveBeenCalled();
  expect(calls).toContain('rag_http');
  vi.unstubAllGlobals();
});

test('组合根：删除守卫与发布面板共用同一份 publish-log，未发布笔记可删除', async () => {
  const preview = await composeApp({ isTauri: false, invoke: vi.fn<InvokeFn>(), env: {} });
  await preview.props.store.create();
  const activeId = preview.props.store.getSnapshot().active?.id;
  expect(activeId).toBeDefined();
  await expect(preview.props.store.remove(activeId!)).resolves.toBe(true);
  expect(preview.props.store.getSnapshot().notes.some((note) => note.id === activeId)).toBe(false);
});
