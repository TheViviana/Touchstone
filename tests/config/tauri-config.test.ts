import { existsSync, readFileSync } from 'node:fs';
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
