import assert from 'node:assert/strict';
import test from 'node:test';
import { checkIpcContract, parseRegistered } from './ipc.mjs';

const LIB = `
tauri::generate_handler![
  commands::app::app_info,
  commands::fs::fs_read_text,
  commands::jobs::run_job,
]`;

test('注册表解析出全部命令（忽略模块路径）', () => {
  assert.deepEqual(parseRegistered(LIB), ['app_info', 'fs_read_text', 'run_job']);
});

test('前端调用名全部注册时通过；后端专用命令不要求前端引用', () => {
  const result = checkIpcContract({
    libRs: LIB,
    sourceTexts: ["invoke('fs_read_text', { path })", "call(invoke, 'run_job')"],
  });
  assert.deepEqual(result.violations, []);
});

test('前端调用了未注册命令时报错', () => {
  const result = checkIpcContract({
    libRs: LIB,
    sourceTexts: ["invoke('fs_read_text')", "invoke('fs_write_magic')"],
  });
  assert.ok(
    result.violations.some(
      (item) => item.rule === 'IPC_UNREGISTERED_COMMAND' && item.detail === 'fs_write_magic',
    ),
  );
});

test('注册但前端从未引用的命令会被点名，重复注册也拦截', () => {
  const lib = `tauri::generate_handler![commands::a::app_info, commands::a::app_info, commands::fs::fs_stat];`;
  const result = checkIpcContract({ libRs: lib, sourceTexts: [''] });
  const rules = result.violations.map((item) => `${item.rule}:${item.detail}`);
  assert.ok(rules.includes('IPC_DUPLICATE_HANDLER:app_info'));
  assert.ok(rules.some((rule) => rule.startsWith('IPC_UNUSED_HANDLER:fs_stat')));
});
