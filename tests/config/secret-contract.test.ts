import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { MAX_LLM_KEY_BYTES } from '@services';

/**
 * 跨语言契约：凭据规范化有 TS 与 Rust 两份实现，长度上限必须一致，
 * 否则会出现"界面接受、Rust 拒绝"（或相反）的分裂行为。
 * 这里直接读 Rust 常量，任何一侧单独改动都会让测试失败。
 */
describe('凭据契约与 Rust 实现一致', () => {
  const rust = readFileSync(join(process.cwd(), 'src-tauri/src/secret_store.rs'), 'utf8');
  const commands = readFileSync(join(process.cwd(), 'src-tauri/src/commands/secrets.rs'), 'utf8');

  test('Key 长度上限两侧一致', () => {
    const match = /const MAX_KEY_BYTES: usize = (\d+);/.exec(rust);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(MAX_LLM_KEY_BYTES);
  });

  test('每种凭据在 Rust 侧都有三件套命令', () => {
    for (const kind of ['llm', 'mineru', 'image', 'tts', 'stt']) {
      for (const suffix of ['status', 'set', 'clear']) {
        expect(commands).toContain(`pub async fn ${kind}_key_${suffix}`);
      }
    }
  });
});
