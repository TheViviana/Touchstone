import assert from 'node:assert/strict';
import test from 'node:test';
import { checkStyleTokens, checkUpdaterPubkeyState } from './doc-drift.mjs';

const TOKENS_CSS =
  ':root {\n  --r-ctl: 7px;\n  --r-inner: 10px;\n  --r-card: 12px;\n  --ctl-h: 28px;\n  --gap: 3px;\n}';
const STYLE_DOC = `\`\`\`css\n${TOKENS_CSS}\n\`\`\``;

test('风格文档令牌与 tokens.css 一致时无违规', () => {
  assert.deepEqual(checkStyleTokens(STYLE_DOC, TOKENS_CSS), []);
});

test('风格文档令牌漂移报 STYLE_TOKEN_DRIFT', () => {
  const drifted = STYLE_DOC.replace('--gap: 3px', '--gap: 6px');
  assert.deepEqual(checkStyleTokens(drifted, TOKENS_CSS), [
    { token: '--gap', reason: 'STYLE_TOKEN_DRIFT', doc: '6px', css: '3px' },
  ]);
});

test('风格文档或 tokens.css 缺少令牌时报 STYLE_TOKEN_MISSING', () => {
  const missingInDoc = STYLE_DOC.replace('  --ctl-h: 28px;\n', '');
  assert.deepEqual(checkStyleTokens(missingInDoc, TOKENS_CSS), [
    { token: '--ctl-h', reason: 'STYLE_TOKEN_MISSING' },
  ]);
  assert.equal(checkStyleTokens('', TOKENS_CSS).length, 5);
});

test('更新器公钥为真实值且文档不再写占位公钥时放行', () => {
  const config = { plugins: { updater: { pubkey: 'A'.repeat(80) } } };
  const docs = [{ path: 'docs/07-RELEASE.md', text: '仓库当前已写入真实公钥' }];
  assert.deepEqual(checkUpdaterPubkeyState(config, docs), []);
});

test('更新器公钥是占位值或过短时拦截', () => {
  assert.deepEqual(checkUpdaterPubkeyState({ plugins: { updater: { pubkey: '占位公钥' } } }, []), [
    { reason: 'UPDATER_PUBKEY_PLACEHOLDER' },
  ]);
  assert.deepEqual(
    checkUpdaterPubkeyState({ plugins: { updater: { pubkey: 'A'.repeat(20) } } }, []),
    [{ reason: 'UPDATER_PUBKEY_PLACEHOLDER' }],
  );
});

test('当前状态文档仍写占位公钥时报 DOC_STALE_UPDATER_PUBKEY', () => {
  const config = { plugins: { updater: { pubkey: 'A'.repeat(80) } } };
  const docs = [{ path: 'docs/10-TROUBLESHOOTING.md', text: '仓库当前占位公钥不可用于真实发布' }];
  assert.deepEqual(checkUpdaterPubkeyState(config, docs), [
    { reason: 'DOC_STALE_UPDATER_PUBKEY', path: 'docs/10-TROUBLESHOOTING.md' },
  ]);
});
