import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkErrorCodeSync,
  checkIpcContract,
  parseGeneratedErrorCodes,
  parseRegistered,
  parseRustErrorCodes,
} from './ipc.mjs';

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

const ERROR_RS = `
pub enum ErrorCode {
    NotLoaded,
    HttpTooLarge,
    // 注释行不算变体
    Internal,
}
`;

const GENERATED_TS = `
export const ERROR_CODES = [
  'NOT_LOADED',
  'HTTP_TOO_LARGE',
  'INTERNAL',
] as const;
`;

test('错误码枚举按 SCREAMING_SNAKE_CASE 解析并与生成表逐项同步', () => {
  assert.deepEqual(parseRustErrorCodes(ERROR_RS), ['NOT_LOADED', 'HTTP_TOO_LARGE', 'INTERNAL']);
  assert.deepEqual(parseGeneratedErrorCodes(GENERATED_TS), [
    'NOT_LOADED',
    'HTTP_TOO_LARGE',
    'INTERNAL',
  ]);
  assert.deepEqual(checkErrorCodeSync({ errorRs: ERROR_RS, generatedTs: GENERATED_TS }), []);
});

test('生成表缺失、过期、重复与顺序漂移都会被拦截', () => {
  const missing = checkErrorCodeSync({
    errorRs: ERROR_RS,
    generatedTs: "export const ERROR_CODES = ['NOT_LOADED', 'INTERNAL'] as const;",
  });
  assert.ok(missing.some((item) => item.rule === 'ERROR_CODE_NOT_GENERATED'));

  const stale = checkErrorCodeSync({
    errorRs: ERROR_RS,
    generatedTs: `${GENERATED_TS.replace('] as const;', "  'EXTRA',\n] as const;")}`,
  });
  assert.ok(stale.some((item) => item.rule === 'ERROR_CODE_STALE_GENERATED'));

  const duplicate = checkErrorCodeSync({
    errorRs: ERROR_RS,
    generatedTs: `${GENERATED_TS.replace("'INTERNAL',", "'INTERNAL',\n  'INTERNAL',")}`,
  });
  assert.ok(duplicate.some((item) => item.rule === 'ERROR_CODE_DUPLICATE'));

  const order = checkErrorCodeSync({
    errorRs: ERROR_RS,
    generatedTs: `export const ERROR_CODES = ['INTERNAL', 'NOT_LOADED', 'HTTP_TOO_LARGE'] as const;`,
  });
  assert.ok(order.some((item) => item.rule === 'ERROR_CODE_ORDER_DRIFT'));
});

test('宏化错误码表解析出线上字符串并与生成表同步', () => {
  const macroErrorRs = `
error_codes! {
    NotLoaded => "NOT_LOADED",
    HttpTooLarge => "HTTP_TOO_LARGE",
    Internal => "INTERNAL",
}
`;
  assert.deepEqual(parseRustErrorCodes(macroErrorRs), ['NOT_LOADED', 'HTTP_TOO_LARGE', 'INTERNAL']);
  assert.deepEqual(checkErrorCodeSync({ errorRs: macroErrorRs, generatedTs: GENERATED_TS }), []);
});

test('缺少枚举或生成表时报告结构性缺失', () => {
  assert.ok(
    checkErrorCodeSync({ errorRs: '', generatedTs: GENERATED_TS }).some(
      (item) => item.rule === 'ERROR_CODE_ENUM_MISSING',
    ),
  );
  assert.ok(
    checkErrorCodeSync({ errorRs: ERROR_RS, generatedTs: '' }).some(
      (item) => item.rule === 'ERROR_CODE_GENERATED_MISSING',
    ),
  );
});
