import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BINDINGS_FILE,
  bindingsSourceDigest,
  checkBindingsSync,
  checkErrorCodeSync,
  checkIpcContract,
  countBindingsCommands,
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

const BINDING_SOURCES = ['trash command source', 'trash source', 'error source'];
const BINDING_DIGEST = bindingsSourceDigest(BINDING_SOURCES);
const BINDING_BODY = `export const commands = {
  trashList: () => __TAURI_INVOKE("trash_list"),
  trashRestore: (id: string) => __TAURI_INVOKE("trash_restore", { id }),
  trashClear: () => __TAURI_INVOKE("trash_clear"),
};
`;
const BINDINGS_TS = `/**
 * 由 pnpm gen:ipc-bindings 生成。
 */
// source-digest: sha256:${BINDING_DIGEST}

${BINDING_BODY}`;

test('IPC 绑定生成物 digest 与源码一致且包含试点命令时通过', () => {
  assert.deepEqual(
    checkBindingsSync({ generatedTs: BINDINGS_TS, sourceTexts: BINDING_SOURCES }),
    [],
  );
  assert.equal(countBindingsCommands(BINDINGS_TS), 3);
  assert.equal(BINDINGS_FILE, 'src/adapters/tauri/ipc-bindings.generated.ts');
});

test('IPC 绑定生成物缺失时报告 IPC_BINDINGS_MISSING', () => {
  const violations = checkBindingsSync({ generatedTs: null, sourceTexts: BINDING_SOURCES });
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'IPC_BINDINGS_MISSING');
  assert.ok(violations[0].detail.includes(BINDINGS_FILE));
  assert.equal(countBindingsCommands(null), 0);
});

test('IPC 绑定缺 digest 头部或源码变更导致 digest 过期时报 IPC_BINDINGS_STALE', () => {
  const noHeader = BINDING_BODY;
  const missing = checkBindingsSync({ generatedTs: noHeader, sourceTexts: BINDING_SOURCES });
  assert.ok(missing.some((item) => item.rule === 'IPC_BINDINGS_STALE'));

  const changedSources = ['trash command source changed', ...BINDING_SOURCES.slice(1)];
  const stale = checkBindingsSync({ generatedTs: BINDINGS_TS, sourceTexts: changedSources });
  assert.ok(
    stale.some(
      (item) => item.rule === 'IPC_BINDINGS_STALE' && item.detail.includes('gen:ipc-bindings'),
    ),
  );
});

test('IPC 绑定缺少试点命令时报 IPC_BINDINGS_COMMAND_MISSING', () => {
  const missingCommand = BINDINGS_TS.replace(/"trash_restore"/g, '"other_command"');
  const violations = checkBindingsSync({
    generatedTs: missingCommand,
    sourceTexts: BINDING_SOURCES,
  });
  assert.ok(
    violations.some(
      (item) =>
        item.rule === 'IPC_BINDINGS_COMMAND_MISSING' && item.detail.includes('trash_restore'),
    ),
  );
  assert.equal(countBindingsCommands(missingCommand), 2);
});
