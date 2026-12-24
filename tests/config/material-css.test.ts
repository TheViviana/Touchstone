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

test('液态玻璃默认关闭不透明，开启才透色模糊并带高光与主题色折光', () => {
  const off = blockOf(tokensCss, "html[data-material='off'],\nhtml:not([data-material])");
  expect(off).toContain('--pop-bg: var(--surface-1)');
  expect(off).toContain('--pop-blur: none');
  expect(off).toContain('--glass-scrim: var(--scrim)');
  expect(off).toContain('--glass-card-bg: var(--surface-2)');
  const on = blockOf(tokensCss, "html[data-material='on']");
  expect(on).toContain('radial-gradient');
  expect(on).toContain('color-mix(in srgb, var(--accent) 16%, transparent)');
  expect(on).toContain('color-mix(in srgb, var(--surface-1) 54%, transparent)');
  expect(on).toContain('--pop-blur: blur(30px) saturate(1.9) brightness(1.04)');
  expect(on).toContain('--glass-nav-bg: color-mix(in srgb, var(--surface-2) 38%, transparent)');
  expect(on).toContain('--glass-card-bg: color-mix(in srgb, var(--surface-2) 54%, transparent)');
  const dark = blockOf(tokensCss, "html[data-theme='dark'][data-material='on']");
  expect(dark).toContain('rgb(255 255 255 / 24%)');
  expect(tokensCss).toContain('@media (prefers-reduced-transparency: reduce)');
  expect(tokensCss).toMatch(
    /prefers-reduced-transparency: reduce[\s\S]*--glass-card-bg: var\(--surface-2\)/,
  );
});
