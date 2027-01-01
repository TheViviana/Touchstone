/**
 * 液态玻璃的「禁令」类源码断言。
 *
 * 正向取值（半透明底、模糊半径、圆角、层级、浮层是否被裁剪）改由 `e2e/workspace.spec.ts`
 * 的计算样式断言覆盖；这里只守不能回退的红线，并保留少量结构锚点，
 * 避免规则整段被删后断言变成空转。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MOTION, PALETTES } from '../../src/ui/backdrop/fluidShader';
import { readAppCss } from './styles-source';

const root = process.cwd();
const appCss = readAppCss();
const tokensCss = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');

function blockOf(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return '';
  const end = css.indexOf('}', start);
  return css.slice(start, end + 1);
}

test('遮罩不写死模糊，材质模糊只走令牌', () => {
  const overlay = blockOf(appCss, '.settings-overlay');
  expect(overlay).not.toBe('');
  expect(overlay).not.toContain('backdrop-filter');
  expect(appCss).not.toMatch(/backdrop-filter:\s*blur\(/);
});

test('材质块不允许渐变、饱和度或亮度增益，旧渐变令牌不得回流', () => {
  const params = blockOf(tokensCss, "html[data-material='on']");
  expect(params).not.toBe('');
  expect(params).not.toContain('gradient');
  // v3 四参数（ADR 0096）：边带不变，磨砂 12px、采样 2px、色散 0.35。
  expect(params).toContain('--band: 3px');
  expect(params).toContain('--lens-blur: 10px');
  expect(params).toContain('--ring-blur: 2px');
  expect(params).toContain('--chroma: 0.35');
  // 面无框后边缘环只做纯模糊采样，不再提亮背景色（ADR 0097）。
  expect(params).toContain('--glass-ring-blur: blur(var(--ring-blur));');

  const on = blockOf(
    tokensCss,
    "html[data-material='on'],\nhtml[data-theme='light'][data-material='on']",
  );
  expect(on).not.toBe('');
  expect(on).not.toContain('gradient');
  expect(on).not.toContain('saturate');
  expect(on).not.toContain('brightness');
  expect(on).toContain('--glass-border: transparent');
  expect(on).toContain('--glass-edge: var(--line)');
  expect(on).toContain('--glass-panel-shadow');
  expect(on).toContain('--glass-inner-shadow');
  expect(on).toContain('--glass-pop-shadow: none');
  expect(on).toContain('--glass-control-shadow');
  expect(on).toContain('--glass-control-active-shadow');
  expect(on).toContain('--glass-pressed-shadow');
  expect(on).toContain('--glass-recessed-shadow');
  expect(on).toContain('--glass-tile-bg');
  expect(on).toContain('--glass-tile-shadow');
  expect(on).not.toContain('--glass-inner-bottom');

  const dark = blockOf(tokensCss, "html[data-theme='dark'][data-material='on']");
  expect(dark).not.toBe('');
  expect(dark).not.toContain('gradient');
  expect(dark).not.toContain('saturate');
  expect(dark).not.toContain('brightness');
  expect(dark).toContain('--glass-border: transparent');
  expect(dark).toContain('--glass-edge: var(--line)');
  expect(dark).toContain('--glass-panel-shadow');
  expect(dark).toContain('--glass-pop-shadow: none');
  expect(dark).toContain('--glass-control-shadow');
  expect(dark).toContain('--glass-pressed-shadow');
  expect(dark).toContain('--glass-tile-bg');
  expect(dark).toContain('--glass-tile-shadow');

  for (const legacy of ['glass-panel-sheen', 'glass-inner-sheen', 'glass-rim-gradient']) {
    expect(tokensCss, legacy).not.toContain(legacy);
    expect(appCss, legacy).not.toContain(legacy);
  }
  // Playwright 无法模拟 prefers-reduced-transparency，这条回退只能留在源码层。
  expect(tokensCss).toContain('@media (prefers-reduced-transparency: reduce)');
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--glass-panel-blur: none/);
  // v2 起几何令牌不再随材质开关变化，回落时只需把四参数归零（ADR 0095）。
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--band: 0px/);
});

test('材质关闭时不残留玻璃模糊与混色，默认仍是实色', () => {
  const off = blockOf(tokensCss, "html[data-material='off'],\nhtml:not([data-material])");
  expect(off).not.toBe('');
  expect(off).not.toContain('blur(');
  expect(off).not.toContain('color-mix');
});

test('窗口、内嵌卡与浮层不铺背景渐变、不创建 isolation、不用 mask 铺渐变亮边', () => {
  const start = appCss.indexOf('/* ================= 液态玻璃 v3');
  expect(start).toBeGreaterThan(-1);
  const material = appCss.slice(start);
  // 结构锚点：三段材质规则都必须存在，否则下面的禁令会空转。
  for (const marker of ['/* 面板内嵌卡片', '/* 浮层最厚', '/* 单一状态']) {
    expect(material, marker).toContain(marker);
  }
  expect(material).not.toContain('background-image');
  expect(material).not.toContain('isolation');
  // 方向光与浮层投影必须真正接到令牌上，而不是只定义不消费。
  expect(material).toContain('box-shadow: var(--glass-panel-shadow)');
  expect(material).toContain('box-shadow: var(--glass-inner-shadow)');
  expect(material).toContain('box-shadow: var(--glass-pop-shadow)');
  // 浮窗去投影（ADR 0100）：液态玻璃开启后各浮层不再投外阴影，未入主列表的三类单独清掉。
  expect(material).toContain('浮窗去投影（ADR 0100）');
  expect(material).toContain('.chat-slash-menu');
  expect(material).toContain('.assistant-context__memory-pop');
  expect(material).toContain('.workspace-toast');
  // 控件与玻璃小格（ADR 0102）：按钮/分段/输入槽/小格用玻璃明暗令牌，不添外投影。
  expect(material).toContain('控件与玻璃小格（ADR 0102）');
  expect(material).toContain('box-shadow: var(--glass-tile-shadow)');
  expect(material).toContain('box-shadow: var(--glass-control-shadow)');
  expect(material).toContain('box-shadow: var(--glass-control-active-shadow)');
  expect(material).toContain('box-shadow: var(--glass-pressed-shadow)');
  expect(material).toContain('box-shadow: var(--glass-recessed-shadow)');
  expect(material).toContain('background-color: var(--glass-control-active-bg)');
  // 嵌套搜索槽（CL-410）：设置左栏的玻璃只画在外层，内层 input 保持透明无框无内影。
  expect(material).toContain("html[data-material='on'] .settings-nav__search .input:focus");
  expect(material).toContain("html[data-material='on'] .settings-nav__search .input:hover");
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--glass-pop-shadow: none/);
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--glass-control-shadow: none/,
  );
  expect(tokensCss).toMatch(/prefers-reduced-transparency: reduce[\s\S]*--glass-tile-shadow: none/);
  // 面无框（ADR 0097）：结构分隔线与分组切换控件共用外框必须存在；控件描边消费 --glass-edge。
  expect(material).toContain('/* 面无框（ADR 0097）');
  expect(material).toContain('.verdict-filter::before');
  expect(material).toContain('border: 1px solid var(--glass-edge)');
  expect(material).toContain('内嵌卡与列表行不再做 3px 边缘采样');
  expect(material).toContain('border-color: transparent;');
  // mask 只允许用来把边缘带挖成环（ADR 0095）：命中 mask-composite 的规则必须消费
  // --glass-ring-blur，且只写 exclude；不用 mask 画渐变亮边。
  const maskRules = material.match(/[^{}]+\{[^{}]*mask-composite[^{}]*\}/g) ?? [];
  expect(maskRules.length).toBeGreaterThan(0);
  for (const rule of maskRules) {
    expect(rule).toContain('var(--glass-ring-blur)');
    expect(rule).toContain('mask-composite: exclude');
    expect(rule).not.toContain('background-image');
  }
});

test('材质分支不得携带几何令牌：缝隙与圆角不随材质开关变化', () => {
  // ADR 0095：--gap / --r-card / --r-inner 一旦写进 [data-material] 分支，
  // 材质开关就会移动窗口面板，这是标题栏左右各移 5px、交通灯错位的根因。
  const branches = [...tokensCss.matchAll(/\[data-material[^{]*\{[^}]*\}/g)].map(
    (match) => match[0],
  );
  expect(branches.length).toBeGreaterThan(0);
  for (const branch of branches) {
    for (const token of ['--gap:', '--r-card:', '--r-inner:']) {
      expect(branch).not.toContain(token);
    }
  }
});

test('动态背景画布不承担窗口磨砂，也不在画布上铺渐变', () => {
  const fluid = blockOf(appCss, '.liquid-backdrop .fluid-backdrop');
  expect(fluid).not.toBe('');
  expect(fluid).not.toContain('gradient');
  expect(fluid).not.toContain('backdrop-filter');
  // ADR 0098/0099/0101：中性冷雾背景——画布轻提对比保留冷雾层次，配色整体偏冷且压低亮度，橙色只留给强调色。
  expect(fluid).toContain('saturate(1.02)');
  expect(fluid).toContain('contrast(1.12)');
  expect(fluid).not.toContain('saturate(1.22)');
  for (const palette of Object.values(PALETTES)) {
    expect(palette.mid[2]).toBeGreaterThan(palette.mid[0]);
    expect(palette.hot[2]).toBeGreaterThan(palette.hot[0]);
    expect(palette.hot[2]).toBeLessThanOrEqual(0.9);
  }
  const mean = (rgb: [number, number, number]) => (rgb[0] + rgb[1] + rgb[2]) / 3;
  expect(PALETTES.dark.base[2]).toBeGreaterThan(PALETTES.dark.base[0]);
  expect(mean(PALETTES.dark.hot) - mean(PALETTES.dark.base)).toBeGreaterThanOrEqual(0.5);
  // ADR 0100/0101：浅色保持高明度冷雾白，同时拉开冷光对比、控制饱和避免大块蓝雾。
  expect(mean(PALETTES.light.base)).toBeGreaterThanOrEqual(0.92);
  expect(mean(PALETTES.light.base) - mean(PALETTES.light.hot)).toBeGreaterThanOrEqual(0.22);
  expect(PALETTES.light.hot[2] - PALETTES.light.hot[0]).toBeLessThan(0.35);
  expect(MOTION.page.power).toBeGreaterThanOrEqual(0.78);
  expect(MOTION.page.power).toBeLessThanOrEqual(0.82);
});
