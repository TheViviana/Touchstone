import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseNoteProblems } from './release-notes.mjs';

const COMPLETE = [
  '# 0.6.0',
  '',
  '- 提交：`1234abc`',
  '- 产物：`src-tauri/target/release/bundle/dmg/砚_0.6.0_aarch64.dmg`',
  '- `shasum -a 256`：`' + 'a'.repeat(64) + '`',
].join('\n');

test('完整的发布说明通过准入检查', () => {
  assert.deepEqual(releaseNoteProblems(COMPLETE, { exists: () => true }), []);
});

test('占位符、缺提交号、缺哈希、缺产物声明分别被拒绝', () => {
  const draft = [
    '# 0.5.0',
    '- 提交：发布前以 `git rev-parse HEAD` 回填最终提交号',
    '- `du -h <产物路径>` 记录体积',
    '- `shasum -a 256 <产物路径>` 记录哈希',
  ].join('\n');

  const problems = releaseNoteProblems(draft, { exists: () => true });
  assert.equal(problems.length, 4);
  assert.match(problems[0], /占位符/);
  assert.match(problems[1], /最终提交号/);
  assert.match(problems[2], /SHA-256/);
  assert.match(problems[3], /未声明桌面产物路径/);
});

test('目标三元组目录下的桌面产物路径同样校验存在性', () => {
  const withTarget = COMPLETE.replace(
    'src-tauri/target/release/',
    'src-tauri/target/aarch64-apple-darwin/release/',
  );
  assert.deepEqual(releaseNoteProblems(withTarget, { exists: () => true }), []);
  const missing = releaseNoteProblems(withTarget, { exists: () => false });
  assert.equal(missing.length, 1);
  assert.match(missing[0], /桌面产物不存在/);
});

test('声明了产物但文件不存在时阻断', () => {
  const problems = releaseNoteProblems(COMPLETE, { exists: () => false });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /桌面产物不存在/);
});

test('只写待办标记同样算草稿', () => {
  assert.match(releaseNoteProblems('TODO 补验证输出', {}).join(), /占位符/);
});

test('引用准确率或 60/60 成绩时必须标注调参集/非泛化口径', () => {
  const claim = `${COMPLETE}\n- RAG 60 题答案准确率 60/60。`;
  const blocked = releaseNoteProblems(claim, { exists: () => true });
  assert.equal(blocked.length, 1);
  assert.match(blocked[0], /调参集|不代表跨语料泛化/);

  const withCaveat = `${COMPLETE}\n- RAG 60 题成绩为调参集成绩，不代表跨语料泛化。`;
  assert.deepEqual(releaseNoteProblems(withCaveat, { exists: () => true }), []);
});
