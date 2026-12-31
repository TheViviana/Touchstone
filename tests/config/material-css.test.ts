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
  const on = blockOf(
    tokensCss,
    "html[data-material='on'],\nhtml[data-theme='light'][data-material='on']",
  );
  expect(on).not.toBe('');
  expect(on).not.toContain('gradient');

  const dark = blockOf(tokensCss, "html[data-theme='dark'][data-material='on']");
  expect(dark).not.toBe('');
  expect(dark).not.toContain('gradient');
  expect(dark).not.toContain('saturate');
  expect(dark).not.toContain('brightness');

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
  const start = appCss.indexOf('/* ================= 液态玻璃 v2');
  expect(start).toBeGreaterThan(-1);
  const material = appCss.slice(start);
  // 结构锚点：三段材质规则都必须存在，否则下面的禁令会空转。
  for (const marker of ['/* 面板内嵌卡片', '/* 浮层最厚', '/* 单一状态']) {
    expect(material, marker).toContain(marker);
  }
  expect(material).not.toContain('background-image');
  expect(material).not.toContain('isolation');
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
});
