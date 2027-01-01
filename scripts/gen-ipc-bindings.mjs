#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 从 Rust 命令签名导出前端 IPC 绑定（ADR 0068，试点 trash_list / trash_restore / trash_clear）。
 * 数据源是 Rust 命令签名与类型；`pnpm gate:ipc` 静态校验 source-digest，Rust 快照测试校验正文。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'src/adapters/tauri/ipc-bindings.generated.ts');
const SOURCES = [
  'src-tauri/src/commands/trash.rs',
  'src-tauri/src/trash.rs',
  'src-tauri/src/error.rs',
];
const COMMANDS = ['trash_list', 'trash_restore', 'trash_clear'];

function sourceDigest() {
  const hash = createHash('sha256');
  SOURCES.forEach((relative, index) => {
    if (index > 0) hash.update('\n');
    hash.update(readFileSync(join(root, relative), 'utf8'), 'utf8');
  });
  return hash.digest('hex');
}

const result = spawnSync(
  'cargo',
  ['test', '--locked', '--quiet', 'ipc_bindings_snapshot', '--', '--nocapture'],
  { cwd: join(root, 'src-tauri'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const match = /^IPC_BINDINGS_SNAPSHOT=(".*")$/m.exec(result.stdout ?? '');
if (!match) {
  process.stderr.write('未找到 IPC_BINDINGS_SNAPSHOT 输出\n');
  process.stderr.write(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  process.exit(1);
}
let body;
try {
  body = JSON.parse(match[1]);
} catch (error) {
  process.stderr.write(`无法解析 IPC 绑定快照：${String(error)}\n`);
  process.exit(1);
}
if (typeof body !== 'string' || body.trim() === '') {
  process.stderr.write('IPC 绑定快照为空或格式不合法\n');
  process.exit(1);
}
for (const command of COMMANDS) {
  if (!body.includes(`"${command}"`)) {
    process.stderr.write(`IPC 绑定快照缺少命令：${command}\n`);
    process.exit(1);
  }
}

const digest = sourceDigest();
const header = `/**
 * 由 \`pnpm gen:ipc-bindings\` 从 Rust 命令签名生成（试点：trash_list / trash_restore / trash_clear）。
 * 请勿手工编辑；修改 Rust 命令或类型后重新运行生成命令（ADR 0068）。
 */
// source-digest: sha256:${digest}

`;
writeFileSync(output, `${header}${body}`);
process.stdout.write(
  `gen:ipc-bindings ok (${COMMANDS.length} commands, sha256 ${digest.slice(0, 12)})\n`,
);
