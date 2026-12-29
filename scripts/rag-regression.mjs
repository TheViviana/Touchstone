import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveEvidenceCommit } from './gates/commit-binding.mjs';
import { historyEntry } from './gates/rag-history.mjs';

const goldPath = join(process.cwd(), 'tests/fixtures/rag2/gold_set_v3.json');
const reportPath = join(process.cwd(), 'reports/rag-regression.json');
const historyPath = join(process.cwd(), 'docs/baselines/rag-regression-history.jsonl');
const config = JSON.parse(
  readFileSync(new URL('../config/quality-gates.json', import.meta.url), 'utf8'),
);
const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8011';
const threshold = Number.parseFloat(process.env.RAG_RET_COV_MIN ?? String(config.rag.retrievalMin));
const live = process.argv.includes('--live');
/**
 * live 证据要能追溯"哪个引擎、哪次提交"：默认引擎已切到 builtin（ADR 0045），
 * 旧 external 桥的通过记录不能继续为 builtin 背书；未显式传 `--engine` 时与出厂默认一致取 builtin。
 */
const engineFlag = process.argv.indexOf('--engine');
const engine =
  (engineFlag >= 0 ? process.argv[engineFlag + 1] : undefined) ??
  process.env.RAG_ENGINE ??
  'builtin';
const commit = resolveEvidenceCommit();

function fail(message) {
  process.stderr.write(`rag-regression: ${message}\n`);
  process.exit(1);
}

function loadGold() {
  const data = JSON.parse(readFileSync(goldPath, 'utf8'));
  if (!Array.isArray(data.items) || data.items.length !== 60) {
    fail(`gold set 应有 60 题，实际 ${data.items?.length ?? 0}`);
  }
  for (const item of data.items) {
    if (!item.id || !item.q || !item.type) {
      fail(`题目字段缺失：${JSON.stringify(item).slice(0, 120)}`);
    }
    if (item.type === 'fact' || item.type === 'multi') {
      if (!Array.isArray(item.doc) || item.doc.length === 0) {
        fail(`${item.id} 缺少期望文档`);
      }
    }
  }
  return data;
}

async function search(question) {
  const response = await fetch(`${baseUrl}/search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: question, topn: 8 }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) fail(`/search 返回 ${response.status}`);
  const data = await response.json();
  return Array.isArray(data.hits) ? data.hits : [];
}

async function main() {
  const gold = loadGold();
  if (!live) {
    process.stdout.write(`rag-regression: offline schema ok (${gold.items.length} items)\n`);
    return;
  }

  const scoreable = gold.items.filter((item) => item.type === 'fact' || item.type === 'multi');
  const misses = [];
  for (const item of scoreable) {
    const hits = await search(item.q);
    const docs = new Set(hits.map((hit) => hit.doc));
    const text = hits.map((hit) => hit.text ?? '').join('\n');
    const crossDoc = item.doc.includes('跨文档');
    const covered = crossDoc
      ? (item.keys ?? []).some((key) => text.includes(key))
      : item.doc.some((doc) => docs.has(doc));
    if (!covered) misses.push({ id: item.id, expected: item.doc, got: [...docs] });
  }

  const coverage = (scoreable.length - misses.length) / scoreable.length;
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    gold: goldPath,
    items: gold.items.length,
    scoreable: scoreable.length,
    retCov: Number(coverage.toFixed(4)),
    threshold,
    misses,
  };
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  // reports/ 被忽略，趋势入版本控制：每次 live 追加一行（含 status），供 release:check 取最近一次通过。
  mkdirSync(dirname(historyPath), { recursive: true });
  appendFileSync(
    historyPath,
    `${JSON.stringify(
      historyEntry({
        at: report.generatedAt,
        retCov: report.retCov,
        items: report.items,
        scoreable: report.scoreable,
        threshold,
        misses: misses.map((item) => item.id),
        status: coverage >= threshold ? 'passed' : 'failed',
        engine,
        commit: commit ?? undefined,
      }),
    )}\n`,
  );

  process.stdout.write(
    `rag-regression: engine=${engine} retCov=${report.retCov} (${scoreable.length - misses.length}/${scoreable.length}) threshold=${threshold}\n`,
  );
  if (coverage < threshold) fail(`retCov ${report.retCov} < ${threshold}`);
}

main().catch((error) => fail(error.message));
