import assert from 'node:assert/strict';
import test from 'node:test';
import { hasErrorLevelLine } from '../probe-log-check.mjs';

test('真实 [ERROR] 日志行必须命中', () => {
  assert.equal(
    hasErrorLevelLine('[2026-12-26][14:06:16][touchstone_lib::state][ERROR] 启动初始化失败：xxx'),
    true,
  );
  assert.equal(hasErrorLevelLine('2026-12-26 ERROR 旧的空格包围格式'), true);
  assert.equal(hasErrorLevelLine('2026-12-26 14:06:16 ERROR 启动失败'), true);
});

test('[WARN] 与正文包含 ERROR 的 INFO 行不得误报', () => {
  assert.equal(
    hasErrorLevelLine('[2026-12-26][14:06:16][touchstone_lib::state][WARN] 配置损坏'),
    false,
  );
  assert.equal(
    hasErrorLevelLine(
      '[2026-12-26][14:06:16][touchstone_lib::state][INFO] 消息正文包含 ERROR 字样',
    ),
    false,
  );
  assert.equal(hasErrorLevelLine(''), false);
  assert.equal(hasErrorLevelLine(null), false);
});
