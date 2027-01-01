import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Tauri IPC 契约：前端调用的命令名必须与 `lib.rs` 的 `generate_handler!` 注册表一致。
 * 真实 WebView ↔ IPC 序列化仍需手工烟雾；这里锁定"名字对不上就白屏"这类静态断裂。
 */
const BACKEND_ONLY = new Set(['app_info', 'db_migrate', 'db_stats']);

export const BINDINGS_FILE = 'src/adapters/tauri/ipc-bindings.generated.ts';
export const BINDINGS_SOURCES = [
  'src-tauri/src/commands/trash.rs',
  'src-tauri/src/trash.rs',
  'src-tauri/src/error.rs',
];
export const BINDINGS_COMMANDS = ['trash_list', 'trash_restore', 'trash_clear'];

/** 生成物 source-digest：与 `scripts/gen-ipc-bindings.mjs` 同一算法（固定顺序、换行分隔）。 */
export function bindingsSourceDigest(sourceTexts) {
  const hash = createHash('sha256');
  sourceTexts.forEach((text, index) => {
    if (index > 0) hash.update('\n');
    hash.update(text, 'utf8');
  });
  return hash.digest('hex');
}

/** 生成物缺失、头部 digest 缺失/过期、试点命令缺失都报稳定规则（ADR 0068）。 */
export function checkBindingsSync({ generatedTs, sourceTexts }) {
  const violations = [];
  if (generatedTs === null || generatedTs === undefined) {
    violations.push({
      rule: 'IPC_BINDINGS_MISSING',
      detail: `${BINDINGS_FILE} 不存在，请运行 pnpm gen:ipc-bindings`,
    });
    return violations;
  }
  const digestMatch = /^\/\/ source-digest: sha256:([0-9a-f]{64})$/m.exec(generatedTs);
  if (!digestMatch) {
    violations.push({
      rule: 'IPC_BINDINGS_STALE',
      detail: `${BINDINGS_FILE} 缺少 source-digest 头部，请运行 pnpm gen:ipc-bindings`,
    });
  } else {
    const expected = bindingsSourceDigest(sourceTexts);
    if (digestMatch[1] !== expected) {
      violations.push({
        rule: 'IPC_BINDINGS_STALE',
        detail: `${BINDINGS_FILE} digest ${digestMatch[1]} ≠ 当前源码 ${expected}，请运行 pnpm gen:ipc-bindings`,
      });
    }
  }
  for (const command of BINDINGS_COMMANDS) {
    if (!generatedTs.includes(`"${command}"`)) {
      violations.push({
        rule: 'IPC_BINDINGS_COMMAND_MISSING',
        detail: `${command} 未出现在 ${BINDINGS_FILE}`,
      });
    }
  }
  return violations;
}

export function countBindingsCommands(generatedTs) {
  if (typeof generatedTs !== 'string') return 0;
  return BINDINGS_COMMANDS.filter((command) => generatedTs.includes(`"${command}"`)).length;
}

export function parseRegistered(libRs) {
  const block = /generate_handler!\[([\s\S]*?)\]/.exec(libRs);
  if (!block) return [];
  return [...block[1].matchAll(/commands::[a-z_]+::([a-z_]+)/g)].map((match) => match[1]);
}

export function parseInvokedCommandNames(sourceTexts) {
  const names = new Set();
  // 适配器把命令名当参数字面量传入（invoke('fs_read_text', ...) / call(invoke, 'mineru_run', ...)）。
  for (const text of sourceTexts) {
    for (const match of text.matchAll(/['"]([a-z][a-z0-9_]*_[a-z0-9_]+)['"]/g)) {
      names.add(match[1]);
    }
    for (const match of text.matchAll(
      /['"](app_info|config_load|workspace_resolve|run_job)['"]/g,
    )) {
      names.add(match[1]);
    }
  }
  return names;
}

export function checkIpcContract({ libRs, sourceTexts }) {
  const violations = [];
  const registered = parseRegistered(libRs);
  if (registered.length === 0) {
    violations.push({
      rule: 'IPC_HANDLERS_MISSING',
      detail: 'lib.rs 没有 generate_handler! 注册表',
    });
  }
  const duplicates = registered.filter((name, index) => registered.indexOf(name) !== index);
  for (const name of new Set(duplicates)) {
    violations.push({ rule: 'IPC_DUPLICATE_HANDLER', detail: name });
  }
  const known = new Set(registered);
  const invoked = parseInvokedCommandNames(sourceTexts);
  for (const name of invoked) {
    // 只有长得像 IPC 命令（与已注册命令同前缀族）的字面量才纳入判定，避免误伤普通字符串。
    const looksLikeCommand = [...known].some((command) =>
      name.startsWith(command.split('_')[0] + '_'),
    );
    if (looksLikeCommand && !known.has(name)) {
      violations.push({ rule: 'IPC_UNREGISTERED_COMMAND', detail: name });
    }
  }
  for (const name of registered) {
    if (!invoked.has(name) && !BACKEND_ONLY.has(name)) {
      violations.push({ rule: 'IPC_UNUSED_HANDLER', detail: `${name} 未在前端引用且不在允许清单` });
    }
  }
  return { registered, invoked: [...invoked], violations };
}

function toScreamingSnake(variant) {
  return variant
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toUpperCase();
}

/** 从 Rust `ErrorCode` 提取线上字符串：优先读 `error_codes!` 单一来源表，兼容旧枚举写法。 */
export function parseRustErrorCodes(errorRs) {
  const table = /error_codes!\s*\{([\s\S]*?)\n\}/.exec(errorRs);
  if (table) {
    return [...table[1].matchAll(/^\s*([A-Z][A-Za-z0-9]*)\s*=>\s*"([A-Z][A-Z0-9_]*)",/gm)].map(
      (match) => match[2],
    );
  }
  const block = /pub enum ErrorCode \{([\s\S]*?)\n\}/.exec(errorRs);
  if (!block) return null;
  return [...block[1].matchAll(/^\s*([A-Z][A-Za-z0-9]*),/gm)].map((match) =>
    toScreamingSnake(match[1]),
  );
}

export function parseGeneratedErrorCodes(tsSource) {
  const block = /export const ERROR_CODES = \[([\s\S]*?)\] as const;/.exec(tsSource);
  if (!block) return [];
  return [...block[1].matchAll(/'([A-Z][A-Z0-9_]*)'/g)].map((match) => match[1]);
}

/** Rust 枚举与前端生成表必须逐项、逐序一致（ADR 0059）。 */
export function checkErrorCodeSync({ errorRs, generatedTs }) {
  const violations = [];
  const rustCodes = parseRustErrorCodes(errorRs);
  if (!rustCodes || rustCodes.length === 0) {
    violations.push({
      rule: 'ERROR_CODE_ENUM_MISSING',
      detail: 'src-tauri/src/error.rs 没有 ErrorCode 枚举',
    });
    return violations;
  }
  const tsCodes = parseGeneratedErrorCodes(generatedTs);
  if (tsCodes.length === 0) {
    violations.push({
      rule: 'ERROR_CODE_GENERATED_MISSING',
      detail: 'src/kernel/error-codes.generated.ts 没有 ERROR_CODES 列表',
    });
    return violations;
  }
  const duplicates = tsCodes.filter((code, index) => tsCodes.indexOf(code) !== index);
  for (const code of new Set(duplicates)) {
    violations.push({ rule: 'ERROR_CODE_DUPLICATE', detail: code });
  }
  for (const code of rustCodes) {
    if (!tsCodes.includes(code)) {
      violations.push({ rule: 'ERROR_CODE_NOT_GENERATED', detail: code });
    }
  }
  for (const code of tsCodes) {
    if (!rustCodes.includes(code)) {
      violations.push({ rule: 'ERROR_CODE_STALE_GENERATED', detail: code });
    }
  }
  if (violations.length === 0 && rustCodes.some((code, index) => tsCodes[index] !== code)) {
    violations.push({
      rule: 'ERROR_CODE_ORDER_DRIFT',
      detail: '错误码顺序与 ErrorCode::ALL 不一致，请运行 pnpm gen:error-codes',
    });
  }
  return violations;
}

export function readIpcSources(root) {
  const libRs = readFileSync(join(root, 'src-tauri/src/lib.rs'), 'utf8');
  const sourceTexts = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
        sourceTexts.push(readFileSync(full, 'utf8'));
      }
    }
  };
  walk(join(root, 'src'));
  return { libRs, sourceTexts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const { libRs, sourceTexts } = readIpcSources(root);
  const { registered, violations } = checkIpcContract({ libRs, sourceTexts });
  const errorRs = readFileSync(join(root, 'src-tauri/src/error.rs'), 'utf8');
  const generatedTs = readFileSync(join(root, 'src/kernel/error-codes.generated.ts'), 'utf8');
  const codeViolations = checkErrorCodeSync({ errorRs, generatedTs });
  violations.push(...codeViolations);
  const bindingsPath = join(root, BINDINGS_FILE);
  const bindingsTs = existsSync(bindingsPath) ? readFileSync(bindingsPath, 'utf8') : null;
  const bindingSources = BINDINGS_SOURCES.map((relative) =>
    readFileSync(join(root, relative), 'utf8'),
  );
  violations.push(...checkBindingsSync({ generatedTs: bindingsTs, sourceTexts: bindingSources }));
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  const codeCount = parseRustErrorCodes(errorRs)?.length ?? 0;
  const bindingsCount = countBindingsCommands(bindingsTs);
  process.stdout.write(
    `ipc: ok (${registered.length} commands, 0 unmatched, ${codeCount} error codes synced, bindings: ok (${bindingsCount} commands))\n`,
  );
}
