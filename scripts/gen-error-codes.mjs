#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 从 Rust 的 `ErrorCode::ALL` 生成前端错误码表（ADR 0059）。
 * 数据源是 Rust 枚举本身，避免手抄；`pnpm gate:ipc` 检查两边是否同步。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'src/kernel/error-codes.generated.ts');

const raw = execFileSync(
  'cargo',
  ['test', '--locked', '--quiet', 'error_code_snapshot', '--', '--nocapture'],
  { cwd: join(root, 'src-tauri'), encoding: 'utf8' },
);
const match = /^ERROR_CODES_SNAPSHOT=(\[.*\])$/m.exec(raw);
if (!match) {
  process.stderr.write('未找到 ERROR_CODES_SNAPSHOT 输出\n');
  process.exit(1);
}
let codes;
try {
  codes = JSON.parse(match[1]);
} catch (error) {
  process.stderr.write(`无法解析错误码快照：${String(error)}\n`);
  process.exit(1);
}
if (
  !Array.isArray(codes) ||
  codes.length === 0 ||
  codes.some((code) => typeof code !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(code))
) {
  process.stderr.write('错误码快照格式不合法\n');
  process.exit(1);
}

const lines = codes.map((code) => `  '${code}',`).join('\n');
const content = `/**
 * 由 \`pnpm gen:error-codes\` 从 \`src-tauri/src/error.rs::ErrorCode::ALL\` 生成。
 * 请勿手工编辑；修改错误码请改 Rust 枚举后重新生成（ADR 0059）。
 */
export const ERROR_CODES = [
${lines}
] as const;
`;
writeFileSync(output, content);
process.stdout.write(`gen:error-codes ok (${codes.length} codes)\n`);
