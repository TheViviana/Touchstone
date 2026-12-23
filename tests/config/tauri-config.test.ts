import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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

const URL_LITERAL = /https?:\/\/[^\s'"`)\]>]+/g;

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

/**
 * 源码里写死的外部网络源：注释行不算，`.invalid` 是 RFC 2606 保留占位域名（EPUB 相对链接解析基准），不会发包。
 * WebView 的 `connect-src` 是构建期写死的静态字符串，源码新增外网地址却没登记进 CSP，桌面端请求会被直接拦掉。
 */
function externalOrigins(): string[] {
  const origins = new Set<string>();
  for (const file of sourceFiles(join(root, 'src'))) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      for (const match of trimmed.matchAll(URL_LITERAL)) {
        let url: URL;
        try {
          url = new URL(match[0].replace(/[.,;:]+$/, ''));
        } catch {
          continue;
        }
        if (url.hostname.endsWith('.invalid')) continue;
        origins.add(url.origin);
      }
    }
  }
  return [...origins].sort();
}

function connectSources(csp: string): string[] {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('connect-src '));
  if (directive === undefined) return [];
  return directive
    .split(/\s+/)
    .slice(1)
    .map((token) => {
      try {
        return new URL(token).origin;
      } catch {
        return token;
      }
    });
}

test('CSP connect-src 覆盖源码写死的外部网络源，联网翻译两个端点必须在列', () => {
  const csp: string = config.app.security.csp;
  expect(typeof csp).toBe('string');
  expect(csp).toContain("default-src 'self'");
  const allowed = connectSources(csp);
  expect(allowed).toContain('https://translate.googleapis.com');
  expect(allowed).toContain('https://api.mymemory.translated.net');
  const origins = externalOrigins();
  expect(origins.length).toBeGreaterThan(0);
  for (const origin of origins) expect(allowed).toContain(origin);
});
