import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { FAULT_CATEGORIES, summarizeCargoTestOutput } from '../test-fault-injection.mjs';

const ROOT = process.cwd();
const REQUIRED_NAMES = [
  '0 字节',
  'GBK+BOM',
  '只读目录/权限',
  '符号链接环',
  '超长路径',
  '磁盘满模拟',
  '并发双写',
  '移走的工作区',
  'iCloud 占位',
  '断电/崩溃半写',
];

function rustSources() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.rs')) files.push(readFileSync(full, 'utf8'));
    }
  };
  walk(join(ROOT, 'src-tauri/src'));
  return files.join('\n');
}

test('故障注入矩阵恰为 10 类且必需类别齐全', () => {
  assert.equal(FAULT_CATEGORIES.length, 10);
  assert.deepEqual(
    FAULT_CATEGORIES.map((item) => item.name),
    REQUIRED_NAMES,
  );
  assert.equal(new Set(FAULT_CATEGORIES.map((item) => item.id)).size, 10);
});

test('每类都有锚点且锚点在 Rust 源码中真实存在', () => {
  const rust = rustSources();
  for (const category of FAULT_CATEGORIES) {
    assert.ok(category.anchors.length >= 1, `${category.name} 缺少锚点`);
    for (const anchor of category.anchors) {
      const fnName = anchor.split('::').pop();
      assert.ok(rust.includes(`fn ${fnName}`), `Rust 源码缺少锚点 ${anchor}`);
    }
  }
  const total = FAULT_CATEGORIES.reduce((sum, item) => sum + item.anchors.length, 0);
  assert.equal(total, 17);
});

test('套件脚本不含 sleep/skip，且写入 package.json 脚本', () => {
  const script = readFileSync(join(ROOT, 'scripts/test-fault-injection.mjs'), 'utf8');
  assert.ok(!/\bsleep\s*\(/.test(script), '故障注入脚本不得用 sleep');
  assert.ok(!/\.skip\s*\(|\btest\.skip\b/.test(script), '故障注入脚本不得跳过用例');
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['test:fault-injection'], 'node scripts/test-fault-injection.mjs');
});

test('cargo test 输出解析识别通过、失败与 0 命中', () => {
  assert.deepEqual(
    summarizeCargoTestOutput(
      'test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 10 filtered out; finished',
    ),
    { sawResult: true, allOk: true, passed: 1, failed: 0, ignored: 0 },
  );
  assert.equal(
    summarizeCargoTestOutput(
      'test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 12 filtered out; finished',
    ).passed,
    0,
  );
  assert.equal(
    summarizeCargoTestOutput('test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured')
      .allOk,
    false,
  );
  assert.equal(summarizeCargoTestOutput('compile error').sawResult, false);
});
