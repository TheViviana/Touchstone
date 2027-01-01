import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseOptions, resolveLocale } from '../../scripts/rag-gold-bridge.mjs';

const baseArgs = ['--corpus', '/tmp/gold-corpus', '--chat-model', 'chat-m'];

test('gold 桥 --rerank-api-key 默认为空，显式传入时生效', () => {
  const plain = parseOptions(baseArgs);
  assert.equal(plain.rerankApiKey, null);
  const explicit = parseOptions([...baseArgs, '--rerank-api-key', 'rr-key']);
  assert.equal(explicit.rerankApiKey, 'rr-key');
});

test('gold 桥 --rerank-api-key 默认复用 --api-key，并支持 TOUCHSTONE_RERANK_API_KEY 覆盖', () => {
  const inherited = parseOptions([...baseArgs, '--api-key', 'llm-key']);
  assert.equal(inherited.apiKey, 'llm-key');
  assert.equal(inherited.rerankApiKey, 'llm-key');

  const previous = process.env.TOUCHSTONE_RERANK_API_KEY;
  process.env.TOUCHSTONE_RERANK_API_KEY = 'env-rr-key';
  try {
    const fromEnv = parseOptions([...baseArgs, '--api-key', 'llm-key']);
    assert.equal(fromEnv.rerankApiKey, 'env-rr-key');
    const explicitWins = parseOptions([...baseArgs, '--rerank-api-key', 'flag-key']);
    assert.equal(explicitWins.rerankApiKey, 'flag-key');
  } finally {
    if (previous === undefined) delete process.env.TOUCHSTONE_RERANK_API_KEY;
    else process.env.TOUCHSTONE_RERANK_API_KEY = previous;
  }
});

test('gold 桥 --locale 默认 zh-Hans（与产品缺省一致），可显式切 en / zh-Hant，非法值拒绝', () => {
  assert.equal(parseOptions(baseArgs).locale, 'zh-Hans');
  assert.equal(parseOptions([...baseArgs, '--locale', 'en']).locale, 'en');
  assert.equal(parseOptions([...baseArgs, '--locale', 'zh-Hant']).locale, 'zh-Hant');
  assert.throws(() => parseOptions([...baseArgs, '--locale', 'fr']), /--locale/);
  // `/ask` 请求级 locale 走同一套校验；缺省回落桥默认值。
  assert.equal(resolveLocale(undefined, 'locale'), 'zh-Hans');
  assert.equal(resolveLocale('en', 'locale'), 'en');
  assert.throws(() => resolveLocale('ja', 'locale'), /locale/);
  assert.throws(() => resolveLocale(123, 'locale'), /locale/);
});

test('gold 桥 --help 注明 --rerank-url 是 base URL（…/v1 或根，勿传完整端点）', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const out = spawnSync(process.execPath, ['scripts/rag-gold-bridge.mjs', '--help'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(out.status, 0);
  const line = out.stdout.split('\n').find((row) => row.includes('--rerank-url'));
  assert.ok(line, '帮助中应有 --rerank-url 行');
  assert.match(line, /base URL/);
  assert.match(line, /…\/v1/);
  assert.match(line, /勿传完整/);
});

test('gold 桥 --cross-lingual 默认关闭，显式传入才开启；--translate-model 缺省复用 --chat-model', () => {
  assert.equal(parseOptions(baseArgs).crossLingual, false);
  assert.equal(parseOptions(baseArgs).translateModel, 'chat-m');
  const enabled = parseOptions([...baseArgs, '--cross-lingual']);
  assert.equal(enabled.crossLingual, true);
  assert.equal(enabled.translateModel, 'chat-m');
  assert.equal(
    parseOptions([...baseArgs, '--cross-lingual', '--translate-model', 'tr-m']).translateModel,
    'tr-m',
  );
});
