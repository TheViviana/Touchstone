/**
 * 金样离线计分：读 `reports/rag-gold/<tag>.jsonl`（rag-gold-run.mjs 的原始结果），
 * 按 `scripts/rag-answer-eval.mjs` 的同一套口径算准确率、分题型、引用命中与跨轮稳定性，
 * 写 `reports/rag-gold/<tag>-report.json` 并追加 `docs/baselines/rag-answer-history.jsonl`。
 *
 * 与在线评测共用 scoreAnswerItem / summarize：避免「离线一套、线上另一套」。
 * 默认取所有已完成的 run；不足 3 轮时报告 `stability: 'insufficient-runs'`，不冒充稳定。
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { evidenceCommit } from './gates/commit-binding.mjs';
import { answerHistoryEntry } from './gates/rag-history.mjs';
import { summarize } from './rag-answer-eval.mjs';

function arg(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const tag = arg('--tag', 's0');
const goldPath = arg('--gold', 'tests/fixtures/rag2/gold_set_v3.json');
const input = arg('--in', `reports/rag-gold/${tag}.jsonl`);
const out = arg('--out', `reports/rag-gold/${tag}-report.json`);
const minRuns = Number(arg('--min-runs', 3));
const strictCitation = !process.argv.includes('--no-strict-citation');

const gold = JSON.parse(readFileSync(goldPath, 'utf8'));
const rows = readFileSync(input, 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '')
  .map((line) => JSON.parse(line));

const runIds = [...new Set(rows.map((row) => row.run))].sort((a, b) => a - b);
const byRun = new Map(runIds.map((run) => [run, {}]));
for (const row of rows) {
  byRun.get(row.run)[row.id] = {
    answer: row.answer,
    citations: row.citations,
    ...(row.abstained !== undefined ? { abstained: row.abstained } : {}),
    ...(row.elapsedMs !== undefined ? { elapsedMs: row.elapsedMs } : {}),
    ...(row.error ? { error: row.error } : {}),
  };
}

const runs = runIds.map((run) => ({
  run,
  summary: summarize(gold.items, byRun.get(run), { strictCitation }),
}));
const last = runs.at(-1).summary;
const worstAccuracy = Math.min(...runs.map((entry) => entry.summary.accuracy));
const worstCitation = Math.min(...runs.map((entry) => entry.summary.citationHitRate));
const meanAccuracy = Number(
  (runs.reduce((sum, entry) => sum + entry.summary.accuracy, 0) / runs.length).toFixed(4),
);

const perType = {};
for (const [type, bucket] of Object.entries(last.perType)) {
  const values = runs.map((entry) => entry.summary.perType[type]?.accuracy ?? 0);
  perType[type] = { items: bucket.items, min: Math.min(...values), last: bucket.accuracy };
}

const unstable = [];
for (const item of gold.items) {
  const verdicts = runs.map(
    (entry) => entry.summary.details.find((detail) => detail.id === item.id)?.correct,
  );
  if (new Set(verdicts).size > 1) unstable.push(item.id);
}

const misses = [...new Set(runs.flatMap((entry) => entry.summary.misses.map((miss) => miss.id)))];
const thresholds = gold.meta?.thresholds ?? {};
const perTypeProblems = Object.entries(thresholds)
  .filter(([type, min]) => perType[type] && typeof min === 'number' && perType[type].min < min)
  .map(([type, min]) => `${type} 最差一轮 ${perType[type].min} < ${min}`);
const config = JSON.parse(readFileSync('config/quality-gates.json', 'utf8'));
const accuracyThreshold = Number(config.rag.answerMin ?? 0.9);
const citationThreshold = Number(config.rag.citationHitMin ?? 0.85);

const report = {
  generatedAt: new Date().toISOString(),
  tag,
  gold: goldPath,
  input,
  strictCitation,
  runs: runs.map((entry) => ({
    run: entry.run,
    accuracy: entry.summary.accuracy,
    correct: entry.summary.correct,
    items: entry.summary.items,
    citationHitRate: entry.summary.citationHitRate,
    citationSupportRate: entry.summary.citationSupportRate,
    citationWeak: entry.summary.citationWeak,
    perType: entry.summary.perType,
    misses: entry.summary.misses,
  })),
  stability:
    runs.length >= minRuns
      ? {
          runs: runs.length,
          unstable,
          unstableRate: Number((unstable.length / gold.items.length).toFixed(4)),
        }
      : { runs: runs.length, status: 'insufficient-runs', required: minRuns, unstable },
  summary: {
    accuracy: worstAccuracy,
    meanAccuracy,
    citationHitRate: worstCitation,
    perType,
    misses,
  },
  thresholds: {
    accuracy: accuracyThreshold,
    citationHitRate: citationThreshold,
    perType: thresholds,
  },
  details: last.details,
  answers: Object.fromEntries(
    [...byRun.entries()].map(([run, responses]) => [
      run,
      Object.fromEntries(
        Object.entries(responses).map(([id, response]) => [
          id,
          {
            answer: response.answer,
            citations: (response.citations ?? []).map((citation) => ({
              doc: citation.doc ?? null,
              chunk_id: citation.chunk_id ?? null,
            })),
            ...(response.elapsedMs !== undefined ? { elapsedMs: response.elapsedMs } : {}),
          },
        ]),
      ),
    ]),
  ),
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);

appendFileSync(
  join('docs/baselines/rag-answer-history.jsonl'),
  `${JSON.stringify(
    answerHistoryEntry({
      at: report.generatedAt,
      items: gold.items.length,
      correct: last.correct,
      accuracy: worstAccuracy,
      citationHitRate: worstCitation,
      accuracyThreshold,
      citationThreshold,
      misses,
      engine: 'builtin',
      commit: evidenceCommit() ?? undefined,
      tag,
    }),
  )}\n`,
);

process.stdout.write(
  `rag-gold-score: runs=${runs.length} worst accuracy=${worstAccuracy} mean=${meanAccuracy} ` +
    `citation=${worstCitation} misses=${misses.join(',') || '无'}\n` +
    `rag-gold-score: 分题型 ${Object.entries(perType)
      .map(([type, value]) => `${type}=${value.last}(${value.min})`)
      .join(' ')} → ${out}\n`,
);
if (runs.length < minRuns) {
  process.stderr.write(`rag-gold-score: 仅 ${runs.length} 轮，稳定性不足（需 ${minRuns} 轮）\n`);
}
if (
  worstAccuracy < accuracyThreshold ||
  worstCitation < citationThreshold ||
  perTypeProblems.length > 0
) {
  for (const problem of perTypeProblems)
    process.stderr.write(`rag-gold-score: 分题型未达标 ${problem}\n`);
  process.stderr.write(
    `rag-gold-score: 低于阈值 accuracy>=${accuracyThreshold} citationHitRate>=${citationThreshold}\n`,
  );
  process.exit(1);
}
