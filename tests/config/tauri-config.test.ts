import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { expect, test } from 'vitest';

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
  const css = readFileSync(join(root, 'src/styles/app.css'), 'utf8');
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
]);

function connectDirective(csp: string): string[] {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('connect-src '));
  return directive === undefined ? [] : directive.split(/\s+/).slice(1);
}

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

test('组合根工厂在桌面端装配 Rust HTTP 桥，浏览器分支保留原生 fetch', () => {
  const compose = readFileSync(join(root, 'src/compose.ts'), 'utf8');
  expect(compose).toContain('isTauri ? createTauriHttpFetch({ invoke }) : undefined');
  expect(readFileSync(join(root, 'src/main.tsx'), 'utf8')).toContain('await composeApp({');
});

test('组合根关键装配不缺失：删除守卫注入 publishRecords，三个网络适配器共用 fetchOptions', () => {
  const compose = readFileSync(join(root, 'src/compose.ts'), 'utf8');
  expect(compose).toContain('publishRecords: () => publisher.list()');
  expect(compose).toContain('createRag2Adapter({ baseUrl: endpoints.ragUrl, ...fetchOptions })');
  expect(compose).toContain('const omlx = createOmlxAdapter({');
  expect(compose).toContain('...(endpoints.llmModel ? { model: endpoints.llmModel } : {}),');
  expect(compose).toContain('createOnlineTranslate(fetchOptions)');
  expect(compose).toContain('const translateChat = createTranslateChat({');
});
