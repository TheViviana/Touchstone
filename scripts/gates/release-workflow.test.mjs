import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLatestJson, renderLatestJson } from '../release/latest-json.mjs';

function runCli(args) {
  return spawnSync(process.execPath, ['scripts/release/latest-json.mjs', ...args], {
    cwd: new URL('../..', import.meta.url).pathname,
    encoding: 'utf8',
  });
}

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'touchstone-latest-json-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const BASE = {
  version: '0.6.0',
  notes: '## 新功能\n- 应用内检查更新',
  pubDate: '2026-12-27T00:00:00Z',
  artifactFileName: 'Touchstone.app.tar.gz',
  signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZQ==\n',
};

test('latest.json：只生成 darwin-aarch64 平台，URL 指向对应 tag 的真实资产', () => {
  const payload = buildLatestJson(BASE);
  assert.equal(payload.version, '0.6.0');
  assert.equal(payload.pub_date, '2026-12-27T00:00:00Z');
  assert.deepEqual(Object.keys(payload.platforms), ['darwin-aarch64']);
  assert.equal(
    payload.platforms['darwin-aarch64'].url,
    'https://github.com/TheViviana/Touchstone/releases/download/v0.6.0/Touchstone.app.tar.gz',
  );
  assert.equal(payload.platforms['darwin-aarch64'].signature, BASE.signature.trim());
  assert.ok(!JSON.stringify(payload).includes('TAURI_SIGNING_PRIVATE_KEY'));
  const custom = buildLatestJson({ ...BASE, tag: 'v0.6.0-rc.1', repo: 'octo/demo' });
  assert.equal(
    custom.platforms['darwin-aarch64'].url,
    'https://github.com/octo/demo/releases/download/v0.6.0-rc.1/Touchstone.app.tar.gz',
  );
  assert.ok(renderLatestJson(BASE).endsWith('\n'));
});

test('latest.json：拒绝非法版本/产物名/签名/时间/泄漏路径', () => {
  assert.throws(() => buildLatestJson({ ...BASE, version: 'v0.6.0' }), /版本号非法/);
  assert.throws(() => buildLatestJson({ ...BASE, version: '' }), /版本号非法/);
  assert.throws(
    () => buildLatestJson({ ...BASE, artifactFileName: '../x.app.tar.gz' }),
    /文件名非法/,
  );
  assert.throws(() => buildLatestJson({ ...BASE, artifactFileName: 'x.dmg' }), /文件名非法/);
  assert.throws(
    () => buildLatestJson({ ...BASE, artifactFileName: '/Users/alice/x.app.tar.gz' }),
    /文件名非法/,
  );
  assert.throws(() => buildLatestJson({ ...BASE, signature: '' }), /缺少更新签名/);
  assert.throws(() => buildLatestJson({ ...BASE, signature: '   \n' }), /缺少更新签名/);
  assert.throws(() => buildLatestJson({ ...BASE, signature: 'bad!sig' }), /签名内容非法/);
  assert.throws(() => buildLatestJson({ ...BASE, notes: '' }), /发布说明不能为空/);
  assert.throws(() => buildLatestJson({ ...BASE, notes: '/Users/alice/notes.md' }), /绝对路径/);
  assert.throws(() => buildLatestJson({ ...BASE, pubDate: 'not-a-date' }), /pub_date/);
  assert.throws(() => buildLatestJson({ ...BASE, repo: 'bad repo' }), /仓库标识非法/);
  assert.throws(() => buildLatestJson({ ...BASE, tag: '0.6.0' }), /tag 非法/);
  assert.throws(() => buildLatestJson({ ...BASE, tag: 'v0.6.0/../x' }), /tag 非法/);
});

test('latest.json CLI：真实文件生成成功；缺签名/缺产物/缺说明明确失败', () => {
  withTempDir((dir) => {
    const artifact = join(dir, 'Touchstone.app.tar.gz');
    const sig = join(dir, 'Touchstone.app.tar.gz.sig');
    const notes = join(dir, '0.6.0.md');
    const out = join(dir, 'latest.json');
    writeFileSync(artifact, 'fake archive');
    writeFileSync(sig, 'c2lnbmF0dXJl\n');
    writeFileSync(notes, '# 0.6.0\n- 更新说明\n');
    const ok = runCli([
      '--version',
      '0.6.0',
      '--artifact',
      artifact,
      '--sig',
      sig,
      '--notes-file',
      notes,
      '--out',
      out,
      '--pub-date',
      '2026-12-27T00:00:00Z',
    ]);
    assert.equal(ok.status, 0, ok.stderr);
    const payload = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(payload.version, '0.6.0');
    assert.match(
      payload.platforms['darwin-aarch64'].url,
      /releases\/download\/v0\.6\.0\/Touchstone\.app\.tar\.gz$/,
    );

    const missingSig = runCli([
      '--version',
      '0.6.0',
      '--artifact',
      artifact,
      '--sig',
      join(dir, 'missing.sig'),
      '--notes-file',
      notes,
      '--out',
      out,
    ]);
    assert.notEqual(missingSig.status, 0);
    assert.match(missingSig.stderr, /缺少签名文件/);

    const missingArtifact = runCli([
      '--version',
      '0.6.0',
      '--artifact',
      join(dir, 'missing.app.tar.gz'),
      '--sig',
      sig,
      '--notes-file',
      notes,
      '--out',
      out,
    ]);
    assert.notEqual(missingArtifact.status, 0);
    assert.match(missingArtifact.stderr, /更新产物不存在/);

    const missingNotes = runCli([
      '--version',
      '0.6.0',
      '--artifact',
      artifact,
      '--sig',
      sig,
      '--notes-file',
      join(dir, 'missing.md'),
      '--out',
      out,
    ]);
    assert.notEqual(missingNotes.status, 0);
    assert.match(missingNotes.stderr, /发布说明不存在/);

    const badArgs = runCli(['--version', '0.6.0']);
    assert.notEqual(badArgs.status, 0);
    assert.match(badArgs.stderr, /缺少必需参数/);
    const unknown = runCli(['--bogus', 'x']);
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /未知参数/);
    const wrongExt = join(dir, 'Touchstone.dmg');
    writeFileSync(wrongExt, 'x');
    const notTar = runCli([
      '--version',
      '0.6.0',
      '--artifact',
      wrongExt,
      '--sig',
      sig,
      '--notes-file',
      notes,
      '--out',
      out,
    ]);
    assert.notEqual(notTar.status, 0);
    assert.match(notTar.stderr, /\.app\.tar\.gz/);
  });
});

test('release.yml：只在 tag v* 或手动触发时发布，校验版本并上传 latest.json', () => {
  const yaml = readFileSync(
    new URL('../../.github/workflows/release.yml', import.meta.url),
    'utf8',
  );
  // 触发条件：只允许 tag 推送与 workflow_dispatch，不得在普通 push / PR 上发布。
  const onBlock = yaml.split('\non:')[1]?.split('\njobs:')[0] ?? '';
  assert.match(onBlock, /workflow_dispatch:/);
  assert.match(onBlock, /dry_run:/);
  assert.match(yaml, /if: \$\{\{ !inputs\.dry_run \}\}/);
  assert.match(onBlock, /tags:/);
  assert.match(onBlock, /- ['"]?v\*['"]?/);
  assert.doesNotMatch(onBlock, /pull_request/);
  assert.doesNotMatch(onBlock, /branches:/);
  assert.match(yaml, /permissions:\s*\n\s*contents:\s*write/);
  assert.match(yaml, /GITHUB_TOKEN/);
  assert.match(yaml, /TAURI_SIGNING_PRIVATE_KEY/);
  assert.match(yaml, /TAURI_SIGNING_PRIVATE_KEY_PASSWORD/);
  assert.match(yaml, /gate:versions/);
  assert.match(yaml, /aarch64-apple-darwin/);
  assert.match(yaml, /scripts\/release\/latest-json\.mjs/);
  assert.match(yaml, /gh release create "\$TAG"/);
  // 已存在的 Release 必须直接失败，禁止 --clobber 覆盖已发布资产（重复发布事故回归）
  assert.doesNotMatch(yaml, /--clobber/);
  assert.doesNotMatch(yaml, /gh release upload/);
  assert.match(yaml, /gh release view "\$TAG"/);
  assert.match(yaml, /已发布资产不可覆盖/);
  assert.match(yaml, /bump 版本并使用新 tag/);
  assert.match(yaml, /actions\/checkout@v7/);
  assert.match(yaml, /secrets\.TAURI_SIGNING_PRIVATE_KEY/);
  assert.match(yaml, /secrets\.TAURI_SIGNING_PRIVATE_KEY_PASSWORD/);
  assert.match(yaml, /缺少|配置 GitHub Secrets|configure/i);
  // 不得把密钥字面值写进工作流
  assert.doesNotMatch(yaml, /minisign encrypted secret key/i);
});

test('ci.yml 日常门禁保持不变（仍不含发布类触发）', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(ci, /gh release create/);
  assert.doesNotMatch(ci, /TAURI_SIGNING_PRIVATE_KEY/);
  assert.match(ci, /push:/);
  assert.match(ci, /pull_request:/);
});
