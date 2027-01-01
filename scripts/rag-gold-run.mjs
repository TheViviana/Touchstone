/**
 * 金样端到端取证（可断点续跑）：加载内置引擎、建内存索引，逐题跑检索 + 生成 + 引用，
 * 把原始结果追加到 `reports/rag-gold/<tag>.jsonl`。重新执行会跳过已完成的 `run:id`。
 *
 * 为什么要断点：索引构建约 40s，60 题生成在本地 9B 上要数分钟；本机沙箱不允许
 * 长驻后台进程，因此拆成多次前台调用，每次 --limit 若干题，结果只追加不改写。
 *
 * 计分不在这里做：`scripts/rag-gold-score.mjs` 读同一份 jsonl 离线算，
 * 这样换评分口径不必重新生成，也不会把「生成」和「判分」耦在一个长进程里。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildState, loadModules } from './rag-gold-bridge.mjs';

function arg(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const tag = arg('--tag', 's0');
const run = Number(arg('--run', 1));
const limit = Number(arg('--limit', 20));
const goldPath = arg('--gold', 'tests/fixtures/rag2/gold_set_v3.json');
const outPath = arg('--out', `reports/rag-gold/${tag}.jsonl`);
const shard = arg('--shard', '0/1').split('/').map(Number);
if (
  shard.length !== 2 ||
  !Number.isInteger(shard[0]) ||
  !Number.isInteger(shard[1]) ||
  shard[1] < 1 ||
  shard[0] < 0 ||
  shard[0] >= shard[1]
) {
  throw new Error('--shard 形如 0/2（第 0 片，共 2 片）');
}

const options = {
  corpus: arg('--corpus', process.env.TOUCHSTONE_GOLD_CORPUS),
  port: 0,
  llmUrl: arg('--llm-url', process.env.TOUCHSTONE_LLM_URL ?? 'http://127.0.0.1:8000'),
  embedModel: arg('--embed-model', process.env.TOUCHSTONE_EMBED_MODEL ?? 'bge-m3-mlx-4bit'),
  chatModel: arg('--chat-model', process.env.TOUCHSTONE_CHAT_MODEL),
  apiKey: arg('--api-key', process.env.TOUCHSTONE_LLM_API_KEY),
  temperature: Number(arg('--temperature', 0)),
  maxTokens: Number(arg('--max-tokens', 1024)),
  topn: Number(arg('--topn', 8)),
  minScore: Number(arg('--min-score', 0)),
  rankMode: arg('--rank-mode', 'fast'),
  tier: arg('--tier', 'baseline'),
  // 跨语言检索（默认关闭）：`--cross-lingual` 开启，翻译模型缺省复用 `--chat-model`。
  crossLingual: process.argv.includes('--cross-lingual'),
  embedBatchSize: Number(arg('--embed-batch-size', 16)),
};
if (!options.corpus) throw new Error('缺少 --corpus（或 TOUCHSTONE_GOLD_CORPUS）');
if (!options.chatModel) throw new Error('缺少 --chat-model（或 TOUCHSTONE_CHAT_MODEL）');
options.translateModel = arg('--translate-model', options.chatModel);

const gold = JSON.parse(readFileSync(goldPath, 'utf8'));
mkdirSync(dirname(outPath), { recursive: true });

const done = new Set();
if (existsSync(outPath)) {
  for (const line of readFileSync(outPath, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    try {
      const row = JSON.parse(line);
      done.add(`${row.run}:${row.id}`);
    } catch {
      // 半行（进程被中断）忽略，由本轮重跑补齐。
    }
  }
}

const modules = await loadModules();
try {
  const state = await buildState(options, modules);
  process.stdout.write(
    `rag-gold-run: 索引 ${state.docs.length} 篇 / ${state.chunks.length} 块 / ${state.dim} 维；` +
      `已完成 ${done.size} 题次，本轮上限 ${limit}\n`,
  );
  let processed = 0;
  for (const [index, item] of gold.items.entries()) {
    if (processed >= limit) break;
    if (index % shard[1] !== shard[0]) continue;
    if (done.has(`${run}:${item.id}`)) continue;
    const started = Date.now();
    let row;
    try {
      const outcome = await state.retrieval.search(item.q);
      const answer = await state.citationSource.ask(item.q);
      row = {
        run,
        id: item.id,
        type: item.type,
        q: item.q,
        answer: answer.answer,
        citations: (answer.citations ?? []).map((citation) => ({
          doc: citation.doc,
          chunk_id: citation.chunk_id,
          ...(citation.text ? { text: String(citation.text).slice(0, 1200) } : {}),
        })),
        hits: outcome.hits.map((hit) => ({ doc: hit.doc, score: hit.score })),
        abstained: outcome.no_evidence,
        abstain_reason: outcome.abstain_reason,
        elapsedMs: Date.now() - started,
        tier: state.tier,
        rankMode: state.options.rankMode,
        temperature: options.temperature,
      };
    } catch (error) {
      row = {
        run,
        id: item.id,
        type: item.type,
        q: item.q,
        answer: '',
        citations: [],
        hits: [],
        error: String(error?.message ?? error),
        elapsedMs: Date.now() - started,
      };
    }
    appendFileSync(outPath, `${JSON.stringify(row)}\n`);
    done.add(`${run}:${item.id}`);
    processed += 1;
    process.stdout.write(
      `rag-gold-run: ${done.size}/${gold.items.length} ${item.id} ` +
        `${row.error ? `ERROR ${row.error}` : `${row.elapsedMs}ms`}\n`,
    );
  }
  process.stdout.write(`rag-gold-run: 本轮完成 ${processed} 题，累计 ${done.size}\n`);
} finally {
  await modules.vite.close();
}
