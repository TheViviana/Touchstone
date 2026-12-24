import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = process.cwd();
const appCss = readFileSync(join(root, 'src/styles/app.css'), 'utf8');
const tokensCss = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');

function blockOf(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return '';
  const end = css.indexOf('}', start);
  return css.slice(start, end + 1);
}

test('设置模态与浮层统一消费液态玻璃令牌，遮罩不写死模糊', () => {
  const modal = blockOf(appCss, '.settings-modal');
  expect(modal).toContain('background: var(--pop-bg)');
  expect(modal).toContain('backdrop-filter: var(--pop-blur)');
  expect(modal).toContain('-webkit-backdrop-filter: var(--pop-blur)');
  const overlay = blockOf(appCss, '.settings-overlay');
  expect(overlay).toContain('background: var(--glass-scrim)');
  expect(overlay).not.toContain('backdrop-filter');
  expect(appCss).not.toMatch(/backdrop-filter:\s*blur\(/);
  expect(blockOf(appCss, '.settings-nav')).toContain('background: var(--glass-nav-bg)');
  expect(blockOf(appCss, '.settings-card')).toContain('background: var(--glass-card-bg)');
  for (const selector of [
    '.rail__pending-pop',
    '.outline-tip',
    '.task-menu__popover',
    '.palette',
  ]) {
    const block = blockOf(appCss, selector);
    expect(block, selector).toContain('background: var(--pop-bg)');
    expect(block, selector).toContain('backdrop-filter: var(--pop-blur)');
  }
});

test('液态玻璃默认关闭不透明，开启才真实磨砂、大圆角并带渐变高光边', () => {
  const off = blockOf(tokensCss, "html[data-material='off'],\nhtml:not([data-material])");
  expect(off).toContain('--pop-bg: var(--surface-1)');
  expect(off).toContain('--pop-blur: none');
  expect(off).toContain('--glass-panel-blur: none');
  expect(off).toContain('--glass-inner-blur: none');
  expect(off).toContain('--glass-rim-gradient: linear-gradient(transparent, transparent)');
  expect(off).toContain('--glass-scrim: var(--scrim)');
  expect(off).toContain('--glass-card-bg: var(--surface-2)');
  const radius = blockOf(tokensCss, "html[data-material='on']");
  expect(radius).toContain('--r-card: 20px');
  expect(radius).toContain('--r-inner: 14px');
  expect(radius).toContain('--gap: 8px');
  const on = blockOf(
    tokensCss,
    "html[data-material='on'],\nhtml[data-theme='light'][data-material='on']",
  );
  expect(on).toContain('radial-gradient');
  expect(on).toContain('color-mix(in srgb, var(--accent) 16%, transparent)');
  expect(on).toContain('--glass-blur: 28px');
  expect(on).toContain('--pop-blur: blur(30px) saturate(1.9) brightness(1.05)');
  expect(on).toContain(
    '--glass-panel-blur: blur(var(--glass-blur)) saturate(1.85) brightness(1.05)',
  );
  expect(on).toContain('--glass-inner-blur: blur(10px) saturate(1.45)');
  expect(on).toContain('--surface-1: color-mix(in srgb, var(--surface-1-solid) 34%, transparent)');
  expect(on).toContain('--surface-2: color-mix(in srgb, var(--surface-2-solid) 28%, transparent)');
  expect(on).toContain(
    '--glass-nav-bg: color-mix(in srgb, var(--surface-2-solid) 26%, transparent)',
  );
  expect(on).toContain(
    '--glass-card-bg: color-mix(in srgb, var(--surface-2-solid) 28%, transparent)',
  );
  expect(on).toContain('--glass-panel-sheen:');
  expect(on).toContain('--glass-rim-gradient:');
  expect(on).toContain('--glass-inner-sheen:');
  const dark = blockOf(tokensCss, "html[data-theme='dark'][data-material='on']");
  expect(dark).toContain('--glass-blur: 30px');
  expect(dark).toContain('--pop-blur: blur(32px) saturate(2.05) brightness(1.08)');
  expect(dark).toContain(
    '--glass-panel-blur: blur(var(--glass-blur)) saturate(2) brightness(1.06)',
  );
  expect(dark).toContain('--glass-inner-blur: blur(11px) saturate(1.55)');
  expect(dark).toContain('--glass-rim-gradient:');
  expect(tokensCss).toContain('@media (prefers-reduced-transparency: reduce)');
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--glass-card-bg: var\(--surface-2-solid\)/,
  );
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--surface-1: var\(--surface-1-solid\)/,
  );
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--glass-panel-blur: none/);
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--r-card: 12px/);
});

test('液态玻璃开启后窗口真实磨砂并带渐变高光边，内嵌卡片叠轻模糊，固定弹层已 Portal 到 body', () => {
  const start = appCss.indexOf("html[data-material='on'] .app-titlebar");
  expect(start).toBeGreaterThan(-1);
  const windowEnd = appCss.indexOf('/* 渐变玻璃边缘', start);
  const windows = appCss.slice(start, windowEnd).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const selector of [
    '.app-titlebar',
    '.app-statusbar',
    '.left-nav',
    '.sidebar',
    '.editor',
    '.rail',
    '.chat-sessions',
    '.chat-main',
    '.citation-inspector',
    '.knowledge-view',
    '.route-placeholder',
    '.panorama-panel',
    '.editor-modal__panel',
  ]) {
    expect(windows, selector).toContain(`html[data-material='on'] ${selector}`);
  }
  expect(windows).toContain('background-image: var(--glass-panel-sheen)');
  expect(windows).toContain('border-color: var(--glass-border)');
  expect(windows).toContain('box-shadow: var(--glass-panel-shadow)');
  expect(windows).toContain('backdrop-filter: var(--glass-panel-blur)');
  expect(windows).toContain('-webkit-backdrop-filter: var(--glass-panel-blur)');
  // 窗口自身不再创建 isolation（会压叠 fixed 后代）；固定弹层改由 Portal 迁到 body。
  expect(windows).not.toContain('isolation');

  const rimEnd = appCss.indexOf('/* 面板内嵌卡片', windowEnd);
  const rim = appCss.slice(windowEnd, rimEnd);
  expect(rim).toContain('background: var(--glass-rim-gradient)');
  expect(rim).toContain('mask-composite: exclude');
  expect(rim).toContain('-webkit-mask-composite: xor');
  expect(rim).toContain('pointer-events: none');
  for (const selector of [
    '.sidebar::after',
    '.editor-modal__panel::after',
    '.settings-modal::after',
  ]) {
    expect(rim, selector).toContain(`html[data-material='on'] ${selector}`);
  }

  const inner = appCss.slice(rimEnd);
  expect(inner).toContain('background-image: var(--glass-inner-sheen)');
  expect(inner).toContain('box-shadow: var(--glass-inner-shadow)');
  expect(inner).toContain('backdrop-filter: var(--glass-inner-blur)');
  expect(inner).toContain('-webkit-backdrop-filter: var(--glass-inner-blur)');
  expect(inner).toContain("html[data-material='on'] .settings-card:not(.settings-card--note)");
  expect(blockOf(appCss, '.model-picker__menu')).toContain('background: var(--pop-bg)');
  expect(blockOf(appCss, '.model-picker__menu')).toContain('backdrop-filter: var(--pop-blur)');
  expect(blockOf(appCss, '.settings-modal')).toContain('backdrop-filter: var(--pop-blur)');
});

test('动态背景组件不替换，仅把画布 CSS 模糊降到 1px 让窗口承担局部磨砂', () => {
  const fluid = appCss.slice(
    appCss.indexOf('.liquid-backdrop .fluid-backdrop {'),
    appCss.indexOf('}', appCss.indexOf('.liquid-backdrop .fluid-backdrop {')) + 1,
  );
  expect(fluid).toContain('filter: blur(1px) saturate(1.18)');
  expect(fluid).toContain('transform: scale(1.03)');
});

test('最近任务浮层所在顶栏层级高于主体内容', () => {
  expect(appCss).toMatch(/\.app-titlebar\s*\{\s*z-index:\s*var\(--z-topbar\);/);
  expect(tokensCss).toMatch(/--z-topbar:\s*20;/);
});
