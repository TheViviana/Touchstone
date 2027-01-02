/**
 * 多形态独立留出集（holdout）评测入口：离线校验、live 运行、计分与基线。
 * 纯函数与冻结/保真/基线逻辑在 `scripts/holdout-core.mjs`。
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { evidenceCommit } from './gates/commit-binding.mjs';
import { scoreAnswerItem, summarizeByType } from './rag-answer-eval.mjs';
import {
  CONTENT_TYPES,
  DEFAULT_BASELINE,
  DEFAULT_HISTORY,
  DEFAULT_LOCK,
  DEFAULT_SAMPLE_ROOT,
  checkFreeze,
  computeImportMetrics,
  historyLine,
  rate,
  readJson,
  sha256File,
  validateHistory,
  validateHoldout,
  writeBaseline,
  writeJson,
} from './holdout-core.mjs';

const DEFAULT_REPORT_DIR = 'reports/holdout';

function latencySummary(values) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return { p50: null, p95: null, samples: 0 };
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
  return { p50: pick(0.5), p95: pick(0.95), samples: sorted.length };
}

/** 单轮汇总：复用 scoreAnswerItem，按内容类型/题型/拒答与延迟拆分。 */
export function summarizeRun(gold, responses, options = {}) {
  const strictCitation = options.strictCitation !== false;
  const details = [];
  const unavailable = [];
  for (const item of gold.items ?? []) {
    if (item.availability === 'corpus-missing') {
      unavailable.push({
        id: item.id,
        contentType: item.contentType,
        reason: item.availabilityReason,
      });
      continue;
    }
    const response = responses[item.id];
    const scored = scoreAnswerItem(item, response, { strictCitation });
    details.push({
      id: item.id,
      type: item.type,
      contentType: item.contentType,
      lang: item.lang,
      ...scored,
      abstained: response?.abstained ?? null,
      elapsedMs: Number.isFinite(response?.elapsedMs) ? response.elapsedMs : null,
      error: response?.error ?? null,
    });
  }
  const correct = details.filter((detail) => detail.correct).length;
  const citationScope = details.filter((detail) => detail.citationExpected);
  const supportScope = citationScope.filter((detail) => detail.citationSupport !== null);
  const byContentType = {};
  for (const contentType of CONTENT_TYPES) {
    if (contentType === 'freshness') continue;
    const bucket = details.filter((detail) => detail.contentType === contentType);
    const bucketUnavailable = unavailable.filter((entry) => entry.contentType === contentType);
    const bucketCitation = bucket.filter((detail) => detail.citationExpected);
    const bucketSupport = bucketCitation.filter((detail) => detail.citationSupport !== null);
    const bucketRefuse = bucket.filter((detail) => detail.type === 'refuse');
    const bucketAnswerable = bucket.filter((detail) => detail.type !== 'refuse');
    byContentType[contentType] = {
      items: bucket.length,
      unavailable: bucketUnavailable.length,
      correct: bucket.filter((detail) => detail.correct).length,
      accuracy: rate(bucket.filter((detail) => detail.correct).length, bucket.length),
      citationHitRate: rate(
        bucketCitation.filter((detail) => detail.citationHit).length,
        bucketCitation.length,
      ),
      citationSupportRate: rate(
        bucketSupport.filter((detail) => detail.citationSupport).length,
        bucketSupport.length,
      ),
      refuseAccuracy: rate(
        bucketRefuse.filter((detail) => detail.correct).length,
        bucketRefuse.length,
      ),
      abstainedOnAnswerableRate: rate(
        bucketAnswerable.filter((detail) => detail.abstained === true).length,
        bucketAnswerable.length,
      ),
      latency: latencySummary(bucket.map((detail) => detail.elapsedMs)),
      misses: bucket.filter((detail) => !detail.correct).map((detail) => detail.id),
    };
  }
  const refuseItems = details.filter((detail) => detail.type === 'refuse');
  const answerable = details.filter((detail) => detail.type !== 'refuse');
  return {
    items: details.length,
    unavailable: unavailable.length,
    correct,
    accuracy: rate(correct, details.length),
    citationScope: citationScope.length,
    citationHitRate: rate(
      citationScope.filter((detail) => detail.citationHit).length,
      citationScope.length,
    ),
    citationSupportRate: rate(
      supportScope.filter((detail) => detail.citationSupport).length,
      supportScope.length,
    ),
    refuseAccuracy: rate(refuseItems.filter((detail) => detail.correct).length, refuseItems.length),
    abstainedOnAnswerableRate: rate(
      answerable.filter((detail) => detail.abstained === true).length,
      answerable.length,
    ),
    latency: latencySummary(details.map((detail) => detail.elapsedMs)),
    perType: summarizeByType(details),
    byContentType,
    unavailableItems: unavailable,
    misses: details
      .filter((detail) => !detail.correct)
      .map((detail) => ({
        id: detail.id,
        contentType: detail.contentType,
        missing: detail.missing,
      })),
    details,
  };
}

/** 多轮汇总：最差准确率/引用、平均、不稳定题；不足 3 轮不冒充稳定。 */
export function summarizeHoldout(gold, rows, options = {}) {
  const minRuns = options.minRuns ?? 3;
  const runIds = [...new Set(rows.map((row) => row.run))].sort((a, b) => a - b);
  const byRun = new Map(runIds.map((run) => [run, {}]));
  for (const row of rows) {
    byRun.get(row.run)[row.id] = {
      answer: row.answer,
      citations: row.citations,
      abstained: row.abstained,
      elapsedMs: row.elapsedMs,
      ...(row.error ? { error: row.error } : {}),
    };
  }
  const runs = runIds.map((run) => ({ run, summary: summarizeRun(gold, byRun.get(run), options) }));
  if (runs.length === 0) return { runs: [], status: 'not_run' };
  const last = runs.at(-1).summary;
  const worstAccuracy = Math.min(...runs.map((entry) => entry.summary.accuracy ?? 0));
  const worstCitation = Math.min(...runs.map((entry) => entry.summary.citationHitRate ?? 0));
  const unstable = [];
  for (const item of gold.items ?? []) {
    if (item.availability === 'corpus-missing') continue;
    const verdicts = runs.map(
      (entry) => entry.summary.details.find((detail) => detail.id === item.id)?.correct,
    );
    if (new Set(verdicts).size > 1) unstable.push(item.id);
  }
  return {
    runs: runs.map((entry) => ({
      run: entry.run,
      accuracy: entry.summary.accuracy,
      correct: entry.summary.correct,
      items: entry.summary.items,
      citationHitRate: entry.summary.citationHitRate,
      citationSupportRate: entry.summary.citationSupportRate,
      refuseAccuracy: entry.summary.refuseAccuracy,
      abstainedOnAnswerableRate: entry.summary.abstainedOnAnswerableRate,
      latency: entry.summary.latency,
      byContentType: entry.summary.byContentType,
      perType: entry.summary.perType,
      misses: entry.summary.misses,
    })),
    summary: {
      items: last.items,
      unavailable: last.unavailable,
      accuracy: worstAccuracy,
      meanAccuracy: Number(
        (runs.reduce((sum, entry) => sum + (entry.summary.accuracy ?? 0), 0) / runs.length).toFixed(
          4,
        ),
      ),
      citationHitRate: worstCitation,
      byContentType: Object.fromEntries(
        CONTENT_TYPES.filter((type) => type !== 'freshness').map((contentType) => {
          const values = runs.map((entry) => entry.summary.byContentType[contentType] ?? {});
          return [
            contentType,
            {
              items: last.byContentType[contentType]?.items ?? 0,
              unavailable: last.byContentType[contentType]?.unavailable ?? 0,
              worstAccuracy: Math.min(
                ...values.map((value) => (value.accuracy === null ? 0 : value.accuracy)),
              ),
              lastAccuracy: last.byContentType[contentType]?.accuracy ?? null,
              worstCitationHitRate: Math.min(
                ...values.map((value) =>
                  value.citationHitRate === null ? 0 : value.citationHitRate,
                ),
              ),
              latency: last.byContentType[contentType]?.latency ?? {
                p50: null,
                p95: null,
                samples: 0,
              },
            },
          ];
        }),
      ),
    },
    stability:
      runs.length >= minRuns
        ? {
            runs: runs.length,
            unstable,
            unstableRate: rate(unstable.length, gold.items?.length ?? 0),
          }
        : { runs: runs.length, status: 'insufficient-runs', required: minRuns, unstable },
    details: last.details,
  };
}

function materializeCorpus(sampleRoot, targetDir) {
  const dir = join(sampleRoot, 'corpus');
  mkdirSync(targetDir, { recursive: true });
  const manifest = readJson(join(dir, 'manifest.json'));
  let count = 0;
  for (const entry of manifest.entries ?? []) {
    if (!entry.review?.published) continue;
    const file = join(sampleRoot, entry.corpusFile);
    if (!existsSync(file)) continue;
    const doc = readJson(file);
    writeFileSync(join(targetDir, `${entry.docId}.md`), String(doc.pageContent ?? ''));
    count += 1;
  }
  if (count === 0) throw new Error('没有可用的已发布语料');
  return targetDir;
}

/** 解析 holdout 语料目录：兼容传样本根、传 corpus 目录与已物化的纯 Markdown 目录。 */
export function resolveCorpusRoot(corpusPath) {
  if (existsSync(join(corpusPath, 'corpus', 'manifest.json'))) return corpusPath;
  if (existsSync(join(corpusPath, 'manifest.json'))) return dirname(corpusPath);
  return null;
}

async function runLive(args, gold) {
  const sampleRoot = resolve(args['sample-root'] ?? DEFAULT_SAMPLE_ROOT);
  const corpusArg =
    args.corpus ?? process.env.TOUCHSTONE_HOLDOUT_CORPUS ?? join(sampleRoot, 'corpus');
  const corpusPath = resolve(corpusArg);
  const tempDir = mkdtempSync(join(tmpdir(), 'touchstone-holdout-'));
  const corpusRoot = resolveCorpusRoot(corpusPath);
  const corpus = corpusRoot ? materializeCorpus(corpusRoot, tempDir) : corpusPath;
  const options = {
    corpus,
    llmUrl: args['llm-url'] ?? process.env.TOUCHSTONE_LLM_URL ?? 'http://127.0.0.1:8000',
    embedModel: args['embed-model'] ?? process.env.TOUCHSTONE_EMBED_MODEL ?? 'bge-m3-mlx-4bit',
    chatModel: args['chat-model'] ?? process.env.TOUCHSTONE_CHAT_MODEL,
    apiKey: args['api-key'] ?? process.env.TOUCHSTONE_LLM_API_KEY,
    temperature: 0,
    maxTokens: Number(args['max-tokens'] ?? 1024),
    topn: Number(args.topn ?? 8),
    minScore: 0,
    rankMode: 'fast',
    tier: 'holdout',
    crossLingual: false,
    embedBatchSize: Number(args['embed-batch-size'] ?? 16),
    port: 0,
  };
  if (!options.chatModel) throw new Error('缺少 --chat-model（或 TOUCHSTONE_CHAT_MODEL）');
  const tag = args.tag ?? 'holdout-baseline';
  const run = Number(args.run ?? 1);
  const limit = Number(args.limit ?? 1000);
  const outPath = args.out ?? join(DEFAULT_REPORT_DIR, `${tag}.jsonl`);
  const shard = String(args.shard ?? '0/1')
    .split('/')
    .map(Number);
  if (shard.length !== 2 || shard[1] < 1 || shard[0] < 0 || shard[0] >= shard[1])
    throw new Error('--shard 形如 0/2');
  mkdirSync(dirname(outPath), { recursive: true });
  const done = new Set();
  if (existsSync(outPath)) {
    for (const line of readFileSync(outPath, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line);
        done.add(`${row.run}:${row.id}`);
      } catch {
        // 半行由本轮补齐
      }
    }
  }
  const { buildState, loadModules } = await import('./rag-gold-bridge.mjs');
  const modules = await loadModules();
  try {
    const state = await buildState(options, modules);
    process.stdout.write(
      `holdout-eval: 索引 ${state.docs.length} 篇 / ${state.chunks.length} 块 / ${state.dim} 维；` +
        `已完成 ${done.size} 题次，本轮上限 ${limit}\n`,
    );
    let processed = 0;
    for (const [index, item] of (gold.items ?? []).entries()) {
      if (processed >= limit) break;
      if (item.availability === 'corpus-missing') continue;
      if (index % shard[1] !== shard[0]) continue;
      if (done.has(`${run}:${item.id}`)) continue;
      const started = Date.now();
      let row;
      try {
        const outcome = await state.retrieval.search(item.q);
        const answer = await state.citationSource.ask(item.q, { locale: item.lang });
        row = {
          run,
          id: item.id,
          type: item.type,
          contentType: item.contentType,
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
          contentType: item.contentType,
          q: item.q,
          answer: '',
          citations: [],
          hits: [],
          error: error instanceof Error ? error.message : String(error),
          elapsedMs: Date.now() - started,
        };
      }
      appendFileSync(outPath, `${JSON.stringify(row)}\n`);
      done.add(`${run}:${item.id}`);
      processed += 1;
      process.stdout.write(
        `holdout-eval: ${item.id} ${row.error ? `ERROR ${row.error}` : `${row.elapsedMs}ms`}\n`,
      );
    }
    process.stdout.write(`holdout-eval: 本轮完成 ${processed} 题，累计 ${done.size}\n`);
  } finally {
    await modules.vite.close();
    if (corpus === tempDir) rmSync(tempDir, { recursive: true, force: true });
  }
}

function usage() {
  return [
    '用法：node scripts/holdout-eval.mjs <模式> [选项]',
    '',
    '模式：',
    '  --check            离线校验 schema/冻结锁/dev 金样/基线/历史（默认）',
    '  --import           计算导入保真指标（OCR CER、表格/公式/图注）',
    '  --run              运行 live 检索+答案（复用内置引擎；需 --chat-model）',
    '  --score            离线计分 reports/holdout/<tag>.jsonl，写报告并追加历史',
    '  --baseline         写 docs/baselines/holdout-baseline.json（无 live 如实 not_run）',
    '  --refreeze         重新生成冻结锁（仅在明确变更 holdout 后使用）',
    '',
    '选项：--tag <name> --run <n> --limit <n> --shard 0/2 --out <path>',
    '      --sample-root <dir> --lock <path> --baseline <path> --history <path>',
    '      --chat-model <n> --llm-url <url> --embed-model <n> --api-key <key>',
  ].join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: {
      check: { type: 'boolean' },
      import: { type: 'boolean' },
      run: { type: 'string' },
      score: { type: 'boolean' },
      baseline: { type: 'boolean' },
      refreeze: { type: 'boolean' },
      tag: { type: 'string' },
      limit: { type: 'string' },
      shard: { type: 'string' },
      out: { type: 'string' },
      'sample-root': { type: 'string' },
      lock: { type: 'string' },
      'baseline-path': { type: 'string' },
      history: { type: 'string' },
      'chat-model': { type: 'string' },
      'llm-url': { type: 'string' },
      'embed-model': { type: 'string' },
      'api-key': { type: 'string' },
      'max-tokens': { type: 'string' },
      topn: { type: 'string' },
      'embed-batch-size': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    allowUnknown: false,
  });
  if (values.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const sampleRoot = resolve(values['sample-root'] ?? DEFAULT_SAMPLE_ROOT);
  const lockPath = resolve(values.lock ?? DEFAULT_LOCK);
  const freeze = checkFreeze({ lockPath, sampleRoot });
  if (values.refreeze) {
    if (!freeze.holdout) throw new Error('没有本机 holdout 文件，无法冻结');
    // 由调用方明确执行；重新计算题集哈希与计数，保留语料锁/dev 哈希。
    const lock = freeze.lock;
    const holdoutPath = freeze.holdoutPath;
    lock.holdout.sha256 = sha256File(holdoutPath);
    lock.holdout.bytes = readFileSync(holdoutPath).length;
    lock.holdout.items = freeze.holdout.items.length;
    lock.holdout.scenarios = freeze.holdout.scenarios.length;
    const byType = {};
    const byContentType = {};
    let unavailable = 0;
    for (const item of freeze.holdout.items) {
      byType[item.type] = (byType[item.type] ?? 0) + 1;
      byContentType[item.contentType] = (byContentType[item.contentType] ?? 0) + 1;
      if (item.availability === 'corpus-missing') unavailable += 1;
    }
    lock.holdout.counts = {
      items: freeze.holdout.items.length,
      scenarios: freeze.holdout.scenarios.length,
      byType,
      byContentType,
      unavailable,
    };
    writeJson(lockPath, lock);
    process.stdout.write(`holdout-eval: 已重新冻结 ${lockPath}（需记 ChangeLog）\n`);
    return;
  }
  if (values.import) {
    const metrics = computeImportMetrics(sampleRoot);
    process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n`);
    return;
  }
  if (values.run !== undefined) {
    if (!freeze.holdout) throw new Error('本机 holdout 题集不存在，无法 live 运行');
    const validation = validateHoldout(freeze.holdout, { sampleRoot, checkContent: true });
    if (!validation.ok) throw new Error(`holdout 校验失败：\n${validation.problems.join('\n')}`);
    await runLive({ ...values, 'sample-root': sampleRoot }, freeze.holdout);
    return;
  }
  if (values.score) {
    if (!freeze.holdout) throw new Error('本机 holdout 题集不存在，无法计分');
    const tag = values.tag ?? 'holdout-baseline';
    const input = values.out ?? join(DEFAULT_REPORT_DIR, `${tag}.jsonl`);
    if (!existsSync(input)) throw new Error(`找不到原始结果：${input}`);
    const rows = readFileSync(input, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line));
    const summary = summarizeHoldout(freeze.holdout, rows, { minRuns: 3 });
    const report = {
      generatedAt: new Date().toISOString(),
      tag,
      status: summary.runs.length > 0 ? 'recorded' : 'not_run',
      holdout: {
        version: freeze.holdout.meta.version,
        sha256: freeze.lock.holdout.sha256,
        items: freeze.holdout.items.length,
      },
      thresholds: null,
      ...summary,
    };
    const reportPath = join(DEFAULT_REPORT_DIR, `${tag}-report.json`);
    writeJson(reportPath, report);
    const historyPath = resolve(values.history ?? DEFAULT_HISTORY);
    appendFileSync(historyPath, `${JSON.stringify(historyLine(report, evidenceCommit()))}\n`);
    if (values.baseline) {
      const metrics = computeImportMetrics(sampleRoot);
      writeBaseline({
        gold: freeze.holdout,
        lock: freeze.lock,
        freeze,
        importMetrics: metrics,
        liveReport: report,
      });
    }
    process.stdout.write(
      `holdout-eval: runs=${report.runs.length} worst accuracy=${report.summary.accuracy} ` +
        `citation=${report.summary.citationHitRate} → ${reportPath}\n`,
    );
    return;
  }
  // 默认 --check / --baseline
  const problems = [...freeze.problems];
  if (freeze.holdout) {
    const validation = validateHoldout(freeze.holdout, { sampleRoot, checkContent: true });
    problems.push(...validation.problems);
  }
  const baselinePath = resolve(values['baseline-path'] ?? DEFAULT_BASELINE);
  if (existsSync(baselinePath)) {
    const baseline = readJson(baselinePath);
    if (baseline.thresholds !== null) problems.push('holdout-baseline.json thresholds 必须为 null');
    if (!['pending-samples', 'not_run', 'recorded'].includes(baseline.status))
      problems.push('holdout-baseline.json status 非法');
  }
  const historyPath = resolve(values.history ?? DEFAULT_HISTORY);
  if (existsSync(historyPath)) {
    problems.push(...validateHistory(readFileSync(historyPath, 'utf8').split('\n')));
  }
  if (values.baseline) {
    if (problems.length > 0) throw new Error(`校验失败：\n${problems.join('\n')}`);
    const metrics = computeImportMetrics(sampleRoot);
    let liveReport = null;
    const tag = values.tag ?? 'holdout-baseline';
    const rawPath = join(DEFAULT_REPORT_DIR, `${tag}.jsonl`);
    if (existsSync(rawPath)) {
      const rows = readFileSync(rawPath, 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line));
      liveReport = summarizeHoldout(freeze.holdout, rows, { minRuns: 3 });
    }
    const baseline = writeBaseline({
      gold: freeze.holdout,
      lock: freeze.lock,
      freeze,
      importMetrics: metrics,
      liveReport,
    });
    process.stdout.write(`holdout-eval: baseline status=${baseline.status} → ${baselinePath}\n`);
  }
  if (problems.length > 0) {
    process.stderr.write(`holdout-eval: 校验失败\n${problems.map((p) => ` - ${p}`).join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  const noteText = freeze.notes.length > 0 ? `（${freeze.notes.join('；')}）` : '';
  process.stdout.write(
    `holdout-eval: ok items=${freeze.holdout?.items.length ?? 0} ` +
      `scenarios=${freeze.holdout?.scenarios.length ?? 0}${noteText}\n`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(
      `holdout-eval: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
