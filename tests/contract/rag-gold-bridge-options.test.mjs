import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOptions } from '../../scripts/rag-gold-bridge.mjs';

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
