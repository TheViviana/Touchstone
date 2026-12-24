import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { answerHistoryEntry } from './gates/rag-history.mjs';

/**
 * RAG 答案级评测：对金样 31 题逐题调用桥的 `/ask`，按 `meta.scoring` 的口径量化
 * 答案正确率与引用命中率，并记入 `docs/baselines/rag-answer-history.jsonl`。
 * 默认只校验金样结构与答案键；`--live` 才访问桥（生产 8010 只读，或 8011 隔离桥）。
 */

const REFUSE_MARKERS = [
  '无法回答',
  '无法确定',
  '没有找到',
  '未找到',
  '未提及',
  '不知道',
  '不足以',
  '不在知识库',
  '没有相关',
  '不能确定',
];
const SEMANTIC_GROUP_MIN = 0.6;

export function normalizeAnswer(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[`*_#>~|\-[\]()]/g, '')
    .replace(/\s+/g, '');
}

/** answer_keys 是语义分组：组内任一写法命中即该组满足；没有 answer_keys 时回退 keys。 */
export function answerGroups(item) {
  if (Array.isArray(item.answer_keys) && item.answer_keys.length > 0) {
    return item.answer_keys.map((group) => (Array.isArray(group) ? group : [group]));
  }
  const keys = Array.isArray(item.keys) ? item.keys : [];
  return keys.map((key) => [key]);
}

export function scoreGroups(answer, groups) {
  if (groups.length === 0) return { satisfied: 0, total: 0, ratio: 0, missing: [] };
  const normalized = normalizeAnswer(answer);
  const missing = [];
  let satisfied = 0;
  for (const group of groups) {
    const hit = group.some((synonym) => normalized.includes(normalizeAnswer(synonym)));
    if (hit) satisfied += 1;
    else missing.push(group);
  }
  return { satisfied, total: groups.length, ratio: satisfied / groups.length, missing };
}

export function isRefusal(answer) {
  const normalized = normalizeAnswer(answer);
  return REFUSE_MARKERS.some((marker) => normalized.includes(normalizeAnswer(marker)));
}

/** 单题评分：返回是否正确、判据缺失项与引用是否命中期望文档。 */
export function scoreAnswerItem(item, response) {
  const answer = String(response?.answer ?? '');
  const citations = Array.isArray(response?.citations) ? response.citations : [];
  const citedDocs = new Set(citations.map((citation) => citation?.doc).filter(Boolean));
  const expectedDocs = Array.isArray(item.doc) ? item.doc.filter((doc) => doc !== '跨文档') : [];

  let correct;
  let missing = [];
  if (item.type === 'refuse') {
    correct = isRefusal(answer);
    if (!correct) missing = ['应明确拒答'];
  } else {
    const groups = answerGroups(item);
    if (groups.length === 0) {
      // bait 必须有 answer_keys 命中：单纯拒答不算纠正。
      correct = false;
      missing = ['缺少 answer_keys 判据'];
    } else {
      const result = scoreGroups(answer, groups);
      correct = result.ratio >= SEMANTIC_GROUP_MIN;
      missing = result.missing.map((group) => group.join(' / '));
    }
  }

  const citationExpected = expectedDocs.length > 0;
  const citationHit = citationExpected
    ? expectedDocs.some((doc) => citedDocs.has(doc))
    : citations.length > 0;

  return { correct, missing, citationHit, citationExpected, citedDocs: [...citedDocs] };
}

/** 汇总全部题目：答案正确率、引用命中率与逐题明细。 */
export function summarize(items, responses) {
  const details = items.map((item) => {
    const scored = scoreAnswerItem(item, responses[item.id]);
    return { id: item.id, type: item.type, ...scored };
  });
  const correct = details.filter((item) => item.correct).length;
  const citationScope = details.filter((item) => item.citationExpected);
  const citationHits = citationScope.filter((item) => item.citationHit).length;
  return {
    items: items.length,
    correct,
    accuracy: items.length === 0 ? 0 : Number((correct / items.length).toFixed(4)),
    citationScope: citationScope.length,
    citationHits,
    citationHitRate:
      citationScope.length === 0 ? 0 : Number((citationHits / citationScope.length).toFixed(4)),
    misses: details
      .filter((item) => !item.correct)
      .map((item) => ({ id: item.id, missing: item.missing })),
    details,
  };
}

export function validateGold(data) {
  const problems = [];
  if (!Array.isArray(data?.items) || data.items.length !== 31) {
    problems.push(`gold set 应有 31 题，实际 ${data?.items?.length ?? 0}`);
    return problems;
  }
  for (const item of data.items) {
    if (
      item.type === 'bait' &&
      (!Array.isArray(item.answer_keys) || item.answer_keys.length === 0)
    ) {
      problems.push(`${item.id}（bait）缺少 answer_keys`);
    }
    if (item.answer_keys !== undefined) {
      const valid =
        Array.isArray(item.answer_keys) &&
        item.answer_keys.every((group) => Array.isArray(group) && group.length > 0);
      if (!valid) problems.push(`${item.id} answer_keys 必须是 list[list[str]]`);
    }
  }
  return problems;
}

async function fetchAnswer(baseUrl, question) {
  const response = await fetch(`${baseUrl}/ask`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: question, stream: false }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`/ask 返回 ${response.status}`);
  return response.json();
}

async function main() {
  const root = process.cwd();
  const live = process.argv.includes('--live');
  const gold = JSON.parse(readFileSync(join(root, 'tests/fixtures/rag2/gold_set_v2.json'), 'utf8'));
  const problems = validateGold(gold);
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`rag-answer-eval: ${problem}\n`);
    process.exit(1);
  }
  if (!live) {
    process.stdout.write(`rag-answer-eval: offline schema ok (${gold.items.length} items)\n`);
    return;
  }

  const config = JSON.parse(readFileSync(join(root, 'config/quality-gates.json'), 'utf8'));
  const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8010';
  const responses = {};
  for (const item of gold.items) {
    responses[item.id] = await fetchAnswer(baseUrl, item.q);
  }
  const summary = summarize(gold.items, responses);
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    gold: 'tests/fixtures/rag2/gold_set_v2.json',
    ...summary,
  };
  const reportPath = join(root, 'reports/rag-answer-eval.json');
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const minAccuracy = Number(config.rag.answerMin ?? 0.8);
  const minCitation = Number(config.rag.citationHitMin ?? 0.85);
  const historyPath = join(root, 'docs/baselines/rag-answer-history.jsonl');
  mkdirSync(dirname(historyPath), { recursive: true });
  appendFileSync(
    historyPath,
    `${JSON.stringify(
      answerHistoryEntry({
        at: report.generatedAt,
        items: report.items,
        correct: report.correct,
        accuracy: report.accuracy,
        citationHitRate: report.citationHitRate,
        accuracyThreshold: minAccuracy,
        citationThreshold: minCitation,
        misses: report.misses.map((item) => item.id),
      }),
    )}\n`,
  );

  process.stdout.write(
    `rag-answer-eval: accuracy=${report.accuracy} (${report.correct}/${report.items}) citationHitRate=${report.citationHitRate} (${report.citationHits}/${report.citationScope})\n`,
  );
  if (summary.accuracy < minAccuracy || summary.citationHitRate < minCitation) {
    process.stderr.write(
      `rag-answer-eval: 低于阈值 accuracy>=${minAccuracy} citationHitRate>=${minCitation}\n`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`rag-answer-eval: ${error.message}\n`);
    process.exit(1);
  });
}
