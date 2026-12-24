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

test('液态玻璃默认关闭不透明，开启后大圆角、厚度分层且正面不铺渐变', () => {
  const off = blockOf(tokensCss, "html[data-material='off'],\nhtml:not([data-material])");
  expect(off).toContain('--pop-bg: var(--surface-1)');
  expect(off).toContain('--pop-blur: none');
  expect(off).toContain('--glass-panel-blur: none');
  expect(off).toContain('--glass-inner-blur: none');
  expect(off).toContain('--glass-rim: transparent');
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
  // 厚度：面板 58% < 卡片 70% < 内嵌槽 80%，浮层 94% 最厚。
  expect(on).toContain('--surface-1: color-mix(in srgb, var(--surface-1-solid) 58%, transparent)');
  expect(on).toContain('--surface-2: color-mix(in srgb, var(--surface-2-solid) 70%, transparent)');
  expect(on).toContain('--surface-3: color-mix(in srgb, var(--surface-3-solid) 80%, transparent)');
  expect(on).toContain(
    '--rail-surface: color-mix(in srgb, var(--rail-surface-solid) 52%, transparent)',
  );
  expect(on).toContain('--pop-bg: color-mix(in srgb, var(--surface-1-solid) 94%, transparent)');
  // 面保持平整：材质块内不得出现任何渐变。
  expect(on).not.toContain('gradient');
  expect(on).toContain('--glass-blur: 24px');
  expect(on).toContain('--pop-blur: blur(22px)');
  expect(on).toContain('--glass-panel-blur: blur(var(--glass-blur)) saturate(1.2)');
  expect(on).toContain('--glass-inner-blur: blur(12px)');
  // 边缘收口：顶缘一线光 + 内侧一线 + 外缘发丝 + 下方短影。
  expect(on).toContain('--glass-rim: rgb(255 255 255 / 90%)');
  expect(on).toContain('--glass-inner: rgb(255 255 255 / 26%)');
  expect(on).toContain('--glass-edge: rgb(24 34 48 / 13%)');
  expect(on).toContain('inset 0 1px 0 var(--glass-rim)');
  expect(on).toContain('0 0 0 1px var(--glass-edge)');
  expect(on).toContain('--glass-state: rgb(28 38 52 / 7%)');

  const dark = blockOf(tokensCss, "html[data-theme='dark'][data-material='on']");
  expect(dark).toContain(
    '--surface-1: color-mix(in srgb, var(--surface-1-solid) 52%, transparent)',
  );
  expect(dark).toContain(
    '--surface-2: color-mix(in srgb, var(--surface-2-solid) 64%, transparent)',
  );
  expect(dark).toContain('--pop-bg: color-mix(in srgb, var(--surface-1-solid) 93%, transparent)');
  expect(dark).not.toContain('gradient');
  expect(dark).toContain('--glass-blur: 26px');
  expect(dark).toContain('--pop-blur: blur(24px)');
  // 深色是材质基准：只模糊，不叠饱和度与亮度增益。
  expect(dark).toContain('--glass-panel-blur: blur(var(--glass-blur))');
  expect(dark).not.toContain('saturate');
  expect(dark).not.toContain('brightness');
  expect(dark).toContain('--glass-inner-blur: blur(13px)');

  expect(tokensCss).not.toContain('glass-panel-sheen');
  expect(tokensCss).not.toContain('glass-inner-sheen');
  expect(tokensCss).not.toContain('glass-rim-gradient');
  expect(tokensCss).toContain('@media (prefers-reduced-transparency: reduce)');
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--glass-card-bg: var\(--surface-2-solid\)/,
  );
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--surface-1: var\(--surface-1-solid\)/,
  );
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--glass-panel-blur: none/);
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--glass-panel-shadow: var\(--specular\)/,
  );
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--r-card: 12px/);
});

test('液态玻璃开启后窗口、内嵌卡与浮层按厚度收口，状态共用一块薄玻璃', () => {
  const start = appCss.indexOf("html[data-material='on'] .app-titlebar");
  expect(start).toBeGreaterThan(-1);
  const windowEnd = appCss.indexOf('/* 面板内嵌卡片', start);
  expect(windowEnd).toBeGreaterThan(start);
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
  // 面保持平整：窗口只消费边缘收口与模糊，不再背景渐变。
  expect(windows).not.toContain('background-image');
  expect(windows).toContain('border-color: var(--glass-border)');
  expect(windows).toContain('box-shadow: var(--glass-panel-shadow)');
  expect(windows).toContain('backdrop-filter: var(--glass-panel-blur)');
  expect(windows).toContain('-webkit-backdrop-filter: var(--glass-panel-blur)');
  // 窗口自身不再创建 isolation（会压叠 fixed 后代）；固定弹层改由 Portal 迁到 body。
  expect(windows).not.toContain('isolation');

  const popoverStart = appCss.indexOf('/* 浮层最厚', windowEnd);
  expect(popoverStart).toBeGreaterThan(windowEnd);
  const inner = appCss.slice(windowEnd, popoverStart);
  expect(inner).toContain('box-shadow: var(--glass-inner-shadow)');
  expect(inner).toContain('backdrop-filter: var(--glass-inner-blur)');
  expect(inner).toContain('-webkit-backdrop-filter: var(--glass-inner-blur)');
  expect(inner).not.toContain('background-image');
  expect(inner).toContain("html[data-material='on'] .settings-card:not(.settings-card--note)");

  const stateStart = appCss.indexOf('/* 单一状态', popoverStart);
  expect(stateStart).toBeGreaterThan(popoverStart);
  const popovers = appCss.slice(popoverStart, stateStart);
  for (const selector of [
    '.settings-modal',
    '.rail__pending-pop',
    '.outline-tip',
    '.task-menu__popover',
    '.palette',
    '.model-picker__menu',
    '.editor-modal__panel',
  ]) {
    expect(popovers, selector).toContain(`html[data-material='on'] ${selector}`);
  }
  expect(popovers).toContain('box-shadow: var(--glass-pop-shadow)');
  expect(popovers).not.toContain('background-image');

  const controls = appCss.slice(stateStart);
  expect(controls).toContain('background-color: var(--glass-state)');
  expect(controls).toContain('--glass-state-rim');
  expect(controls).toContain('.left-nav__item--active');
  expect(controls).toContain("aria-pressed='true'");
  // 默认按钮规则必须排除已按下的图标按钮，主色底不能被浅玻璃覆盖。
  expect(controls).toMatch(/\.button:not\([\s\S]*?\[aria-pressed='true'\]/);
  expect(controls).toContain('background-color: var(--glass-control)');
  expect(controls).not.toContain('mask-composite');

  // 旧的渐变面与伪元素亮边必须彻底移除。
  expect(appCss).not.toContain('glass-rim-gradient');
  expect(appCss).not.toContain('glass-panel-sheen');
  expect(appCss).not.toContain('glass-inner-sheen');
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
