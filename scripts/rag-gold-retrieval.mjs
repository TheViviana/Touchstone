/**
 * 检索覆盖率专项：只跑检索，不调生成模型。
 *
 * 用途：P0/P1 的改动主要影响「期望文档有没有进前 8」，用 60 题 × 一次嵌入就能在
 * 一两分钟内量出 hit@8 / MRR，不必等 9B 模型逐题生成。答案级仍以
 * `rag-gold-run.mjs` + `rag-gold-score.mjs` 为准。
 *
 * 用法：
 *   node scripts/rag-gold-retrieval.mjs --corpus <dir> --rank-mode fast --tag s1-fast
 *   node scripts/rag-gold-retrieval.mjs --corpus <dir> --rank-mode rrf  --tag s0-rrf
 *   # 重排实验（默认关闭；传入 --rerank-url 才启用，默认行为不变）
 *   node scripts/rag-gold-retrieval.mjs --corpus <dir> --rerank-url http://127.0.0.1:8015 \
 *     --rerank-model <name> [--rerank-cap <n>] --tag p1-4b-c1-full
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildState, loadModules } from './rag-gold-bridge.mjs';

function arg(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const corpus = arg('--corpus', process.env.TOUCHSTONE_GOLD_CORPUS);
if (!corpus) throw new Error('缺少 --corpus（或 TOUCHSTONE_GOLD_CORPUS）');
const goldPath = arg('--gold', 'tests/fixtures/rag2/gold_set_v3.json');
const rankMode = arg('--rank-mode', 'fast');
if (rankMode !== 'fast' && rankMode !== 'rrf') throw new Error('--rank-mode 只能是 fast / rrf');
const topn = Number(arg('--topn', 8));
const rerankUrl = arg('--rerank-url', process.env.TOUCHSTONE_RERANK_URL);
const rerankModel = arg('--rerank-model', process.env.TOUCHSTONE_RERANK_MODEL ?? 'local-rerank');
const rerankCap = Number(arg('--rerank-cap', 0));
if (!Number.isInteger(rerankCap) || rerankCap < 0) {
  throw new Error('--rerank-cap 必须是非负整数');
}
const rerankTimeoutMs = Number(arg('--rerank-timeout-ms', 15_000));
if (!Number.isFinite(rerankTimeoutMs) || rerankTimeoutMs <= 0) {
  throw new Error('--rerank-timeout-ms 必须是正数');
}
const tag = arg('--tag', `retrieval-${rankMode}`);
const outPath = arg('--out', `reports/rag-gold/${tag}-retrieval.json`);
// 跨语言检索（默认关闭）：`--cross-lingual` 开启，翻译模型缺省复用 `--chat-model`。
const crossLingual = process.argv.includes('--cross-lingual');
const chatModel = arg('--chat-model', process.env.TOUCHSTONE_CHAT_MODEL ?? 'unused');
const translateModel = arg('--translate-model', chatModel);

const options = {
  corpus,
  port: 0,
  llmUrl: arg('--llm-url', process.env.TOUCHSTONE_LLM_URL ?? 'http://127.0.0.1:8000'),
  embedModel: arg('--embed-model', process.env.TOUCHSTONE_EMBED_MODEL ?? 'bge-m3-mlx-4bit'),
  chatModel,
  translateModel,
  crossLingual,
  apiKey: arg('--api-key', process.env.TOUCHSTONE_LLM_API_KEY),
  temperature: 0,
  maxTokens: 64,
  topn,
  minScore: Number(arg('--min-score', 0)),
  rankMode,
  ...(rerankUrl ? { rerankUrl, rerankModel, rerankCap, rerankTimeoutMs } : {}),
  tier: `retrieval-${rankMode}`,
  embedBatchSize: Number(arg('--embed-batch-size', 16)),
};

const gold = JSON.parse(readFileSync(goldPath, 'utf8'));
const modules = await loadModules();
try {
  const state = await buildState(options, modules);
  process.stdout.write(
    `rag-gold-retrieval: ${state.docs.length} 篇 / ${state.chunks.length} 块 / ${state.dim} 维；` +
      `rankMode=${rankMode} topK=${topn} crossLingual=${crossLingual}\n`,
  );
  const rows = [];
  for (const item of gold.items) {
    const expected = Array.isArray(item.doc) ? item.doc.filter((doc) => doc !== '跨文档') : [];
    const started = Date.now();
    const outcome = await state.retrieval.search(item.q, { topK: topn });
    const docs = outcome.hits.map((hit) => hit.doc);
    const rank = expected.length === 0 ? null : docs.findIndex((doc) => expected.includes(doc)) + 1;
    rows.push({
      id: item.id,
      type: item.type,
      expected,
      rank: rank === 0 ? null : rank,
      hit: rank !== null && rank > 0,
      docs,
      scores: outcome.hits.map((hit) => hit.score),
      abstained: outcome.no_evidence,
      elapsedMs: Date.now() - started,
    });
  }

  function stats(filter) {
    const bucket = rows.filter(filter);
    const measured = bucket.filter((row) => row.expected.length > 0);
    const hits = measured.filter((row) => row.hit).length;
    const mrr =
      measured.length === 0
        ? 0
        : measured.reduce((sum, row) => sum + (row.hit ? 1 / row.rank : 0), 0) / measured.length;
    return {
      items: bucket.length,
      measured: measured.length,
      hits,
      hitRate: measured.length === 0 ? null : Number((hits / measured.length).toFixed(4)),
      mrr: Number(mrr.toFixed(4)),
      misses: measured.filter((row) => !row.hit).map((row) => row.id),
    };
  }

  const summary = {
    overall: stats(() => true),
    fact: stats((row) => row.type === 'fact'),
    multi: stats((row) => row.type === 'multi'),
    bait: stats((row) => row.type === 'bait'),
    refuse: stats((row) => row.type === 'refuse'),
  };
  const report = {
    generatedAt: new Date().toISOString(),
    tag,
    rankMode,
    topn,
    ...(rerankUrl
      ? {
          rerank: { enabled: true, model: rerankModel, cap: rerankCap, timeoutMs: rerankTimeoutMs },
        }
      : {}),
    gold: goldPath,
    items: rows.length,
    summary,
    details: rows,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  for (const [name, value] of Object.entries(summary)) {
    process.stdout.write(
      `rag-gold-retrieval: ${name} hit@${topn}=${value.hitRate} mrr=${value.mrr} ` +
        `(${value.hits}/${value.measured})${value.misses.length ? ` miss=${value.misses.join(',')}` : ''}\n`,
    );
  }
  process.stdout.write(`rag-gold-retrieval: → ${outPath}\n`);
} finally {
  await modules.vite.close();
}
