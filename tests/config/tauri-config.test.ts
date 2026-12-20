import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = process.cwd();
const config = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const capability = JSON.parse(
  readFileSync(join(root, 'src-tauri/capabilities/default.json'), 'utf8'),
);

test('窗口使用 Overlay 标题栏并保留原生装饰', () => {
  const windowConfig = config.app.windows[0];
  expect(windowConfig.titleBarStyle).toBe('Overlay');
  expect(windowConfig.hiddenTitle).toBe(true);
  expect(windowConfig.decorations).toBe(true);
  expect(windowConfig.minWidth).toBe(1024);
  expect(windowConfig.minHeight).toBe(680);
});

test('capability 允许 startDragging', () => {
  expect(capability.permissions).toContain('core:window:allow-start-dragging');
});

test('没有使用 -webkit-app-region 拖拽', () => {
  const css = readFileSync(join(root, 'src/styles/app.css'), 'utf8');
  expect(css).not.toContain('-webkit-app-region');
});
