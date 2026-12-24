import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Tauri IPC 契约：前端调用的命令名必须与 `lib.rs` 的 `generate_handler!` 注册表一致。
 * 真实 WebView ↔ IPC 序列化仍需手工烟雾；这里锁定"名字对不上就白屏"这类静态断裂。
 */
const BACKEND_ONLY = new Set(['app_info', 'db_migrate', 'db_stats']);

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
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  process.stdout.write(`ipc: ok (${registered.length} commands, 0 unmatched)\n`);
}
