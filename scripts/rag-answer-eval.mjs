import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evidenceCommit } from './gates/commit-binding.mjs';
import { answerHistoryEntry } from './gates/rag-history.mjs';
import { checkGold } from './rag-gold-check.mjs';

/**
 * RAG 答案级评测：对金样 60 题逐题调用桥的 `/ask`，量化答案正确率、分题型准确率、
 * 引用命中率与多轮稳定性，写入报告与只追加历史。
 *
 * 口径（与 docs/08-RAG-REGRESSION.md 对齐）：
 * - 答案：answer_keys 语义组满足率 ≥ 0.6 判对；refuse 必须明确拒答；bait 必须纠正前提。
 * - 引用：默认严格模式。期望文档命中是必要条件；答案带 [n] 时编号必须落在引用范围内；
 *   无 [n] 时至少一条引用块的正文要能支撑一个答案组，避免「把所有 hits 当引用」虚高。
 * - 稳定性：默认连跑 3 轮，同一题跨轮对错翻转记为 unstable；门禁取最差一轮。
 * - 温度：由桥固定（`--temperature`，默认 0），脚本不传，避免调用方漏传导致漂移。
 * - 语言：金样 `meta.lang === 'en'` 时报告默认写 `reports/rag-answer-eval-en.json`、
 *   live 历史追加到 `docs/baselines/rag-answer-en-history.jsonl`，不污染中文历史；同口径下
 *   问答以 `locale=en` 发给桥（对齐产品英文界面 `ask.stream({locale})`），中文金样默认不传。
 * - 状态：总准确率、引用命中率与分题型阈值任一不达标，历史行即记 `failed`。
 *
 * 离线只校验结构；`--live` 才访问桥。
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
// 英文拒答表达：与中文同一套归一化（lower-case、去 markdown 符号与空白）后匹配。
// 前两条是产品英文提示词与内置拒答文案规定的原句（system.rag.defaultPrompt 规则 1
// 的 "not mentioned in the material"、system.rag.abstain.* 的 "not mentioned in the
// reference material"），与中文标记收录「未提及」同理，避免模型正确拒答却被判错。
const REFUSE_MARKERS_EN = [
  'not mentioned in the material',
  'not mentioned in the reference material',
  'not mentioned in the knowledge base',
  'not mentioned in the provided',
  'not covered in the provided',
  'not covered in the knowledge base',
  'not in the knowledge base',
  'not found in the knowledge base',
  'cannot determine',
  'no relevant information',
  'no information available',
  'not enough information',
  'insufficient information',
  'cannot answer',
  "can't answer",
  'unable to answer',
  'unable to determine',
  'does not mention',
  "i don't know",
  'do not know',
  'unknown',
];
const SEMANTIC_GROUP_MIN = 0.6;
const DEFAULT_GOLD = 'tests/fixtures/rag2/gold_set_v3.json';
const DEFAULT_RUNS = 3;
const DEFAULT_REPORT = 'reports/rag-answer-eval.json';
const DEFAULT_REPORT_EN = 'reports/rag-answer-eval-en.json';
const DEFAULT_HISTORY = 'docs/baselines/rag-answer-history.jsonl';
const DEFAULT_HISTORY_EN = 'docs/baselines/rag-answer-en-history.jsonl';

export function normalizeAnswer(text) {
  return (
    String(text ?? '')
      .toLowerCase()
      // 排版连字符/破折号（U+2010–U+2015、U+2212、U+FF0D）与 ASCII '-' 等价：
      // 推理模型常输出 U+2011 不换行连字符（self‑contained、1.0.0‑alpha、built‑in），
      // 语义与语料/判据里的 '-' 相同，不应因字符变体判错。
      .replace(/[\u2010-\u2015\u2212\uFF0D]/g, '-')
      .replace(/[`*_#>~|\-[\]()]/g, '')
      .replace(/\s+/g, '')
  );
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
  return [...REFUSE_MARKERS, ...REFUSE_MARKERS_EN].some((marker) =>
    normalized.includes(normalizeAnswer(marker)),
  );
}

/** 报告与历史落点：英文金样走独立文件，显式 --out 优先；中文金样保持原默认。 */
export function resolveEvalPaths(gold, out) {
  const english = gold?.meta?.lang === 'en';
  return {
    report: out || (english ? DEFAULT_REPORT_EN : DEFAULT_REPORT),
    history: english ? DEFAULT_HISTORY_EN : DEFAULT_HISTORY,
  };
}

const EVAL_LOCALES = ['zh-Hans', 'zh-Hant', 'en'];

/**
 * 问答语言口径：与产品一致——界面语言 `locale` 随每次提问传给引用源（见 `ChatView` 的 `ask.stream({locale})`）。
 * 英文金样默认以 `locale=en` 运行（英文系统提示词 + 输出语言指令）；中文金样默认不传 `locale`，
 * 保持原有 `zh-Hans` 口径一字不变；显式 `--locale` 优先。
 */
export function resolveEvalLocale(gold, explicit = '') {
  const value = String(explicit ?? '').trim();
  if (value !== '') {
    if (!EVAL_LOCALES.includes(value)) {
      throw new Error(`--locale 只能是 ${EVAL_LOCALES.join(' / ')}`);
    }
    return value;
  }
  return gold?.meta?.lang === 'en' ? 'en' : null;
}

/** 单次 run 的退出判定：总准确率、引用命中率、分题型三者任一不达标即 failed。 */
export function evalStatus(agg, thresholds) {
  const failed =
    agg.worstAccuracy < thresholds.accuracy ||
    agg.worstCitationHitRate < thresholds.citationHitRate ||
    (Array.isArray(agg.perTypeProblems) && agg.perTypeProblems.length > 0);
  return failed ? 'failed' : 'passed';
}

function citationMatchesStrict(item, answer, citations) {
  const expectedDocs = Array.isArray(item.doc) ? item.doc.filter((doc) => doc !== '跨文档') : [];
  if (expectedDocs.length === 0) return { hit: citations.length > 0, support: null, weak: false };
  const docHit = citations.some((citation) => expectedDocs.includes(citation?.doc));
  const hasText = citations.every((citation) => String(citation?.text ?? '').trim() !== '');
  if (!hasText) return { hit: docHit, support: null, weak: docHit };
  const groups = answerGroups(item);
  const support = citations.some((citation) => {
    if (!expectedDocs.includes(citation?.doc)) return false;
    const text = normalizeAnswer(citation?.text ?? '');
    return (
      text !== '' &&
      groups.some((group) => group.some((key) => text.includes(normalizeAnswer(key))))
    );
  });
  // 门禁看「引用的文档对不对」（与历史口径可比）；块级支撑单列为 support，避免截断文本造成假阴性。
  return { hit: docHit, support, weak: docHit && !support };
}

/** 单题评分：返回是否正确、判据缺失项、引用是否命中与引用是否弱证据。 */
export function scoreAnswerItem(item, response, options = {}) {
  const strictCitation = options.strictCitation !== false;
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
  let citationHit;
  let citationWeak = false;
  let citationSupport = null;
  if (!citationExpected) {
    citationHit = citations.length > 0;
  } else if (strictCitation) {
    const strict = citationMatchesStrict(item, answer, citations);
    citationHit = strict.hit;
    citationWeak = strict.weak;
    citationSupport = strict.support;
  } else {
    citationHit = expectedDocs.some((doc) => citedDocs.has(doc));
  }

  return {
    correct,
    missing,
    citationHit,
    citationExpected,
    citationWeak,
    citationSupport,
    citedDocs: [...citedDocs],
  };
}

/** 引用核验得分：响应带 claimChecks 时统计 supported 占比；没有核验数据返回 null。 */
export function scoreClaimSupport(response) {
  const checks = Array.isArray(response?.claimChecks) ? response.claimChecks : [];
  if (checks.length === 0) return null;
  const supported = checks.filter((check) => check?.level === 'supported').length;
  return { supported, total: checks.length, rate: Number((supported / checks.length).toFixed(4)) };
}

function rate(numerator, denominator) {
  return denominator === 0 ? 0 : Number((numerator / denominator).toFixed(4));
}

export function summarizeByType(details) {
  const byType = {};
  for (const detail of details) {
    const bucket = (byType[detail.type] ??= { items: 0, correct: 0 });
    bucket.items += 1;
    if (detail.correct) bucket.correct += 1;
  }
  return Object.fromEntries(
    Object.entries(byType).map(([type, bucket]) => [
      type,
      { ...bucket, accuracy: rate(bucket.correct, bucket.items) },
    ]),
  );
}

/** 汇总全部题目：答案正确率、引用命中率、引用核验支持率与逐题明细。 */
export function summarize(items, responses, options = {}) {
  const details = items.map((item) => {
    const scored = scoreAnswerItem(item, responses[item.id], options);
    const claimSupport = scoreClaimSupport(responses[item.id]);
    return {
      id: item.id,
      type: item.type,
      ...scored,
      ...(claimSupport ? { claimSupport } : {}),
    };
  });
  const correct = details.filter((item) => item.correct).length;
  const citationScope = details.filter((item) => item.citationExpected);
  const citationHits = citationScope.filter((item) => item.citationHit).length;
  const supportScope = citationScope.filter((item) => item.citationSupport !== null);
  const supportHits = supportScope.filter((item) => item.citationSupport).length;
  const claimScope = details.filter((item) => item.claimSupport);
  const claimTotal = claimScope.reduce((sum, item) => sum + item.claimSupport.total, 0);
  const claimSupported = claimScope.reduce((sum, item) => sum + item.claimSupport.supported, 0);
  return {
    items: items.length,
    correct,
    accuracy: rate(correct, items.length),
    citationScope: citationScope.length,
    citationHits,
    citationHitRate: rate(citationHits, citationScope.length),
    citationWeak: citationScope.filter((item) => item.citationWeak).length,
    citationSupportRate: supportScope.length === 0 ? null : rate(supportHits, supportScope.length),
    claimScope: claimScope.length,
    claimSupported,
    claimSupportRate: claimTotal === 0 ? null : rate(claimSupported, claimTotal),
    perType: summarizeByType(details),
    misses: details
      .filter((item) => !item.correct)
      .map((item) => ({ id: item.id, missing: item.missing })),
    details,
  };
}

export function validateGold(data) {
  return checkGold(data).problems;
}

async function fetchJson(url, init, timeoutMs) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok)
    throw new Error(`${url} 返回 ${response.status}：${(await response.text()).slice(0, 200)}`);
  return response.json();
}

async function fetchAnswer(baseUrl, question, timeoutMs, locale) {
  return fetchJson(
    `${baseUrl}/ask`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: question,
        stream: false,
        ...(locale ? { locale } : {}),
      }),
    },
    timeoutMs,
  );
}

function parseArgs(argv) {
  const value = (flag, fallback) => {
    const index = argv.indexOf(flag);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  return {
    live: argv.includes('--live'),
    gold: value('--gold', DEFAULT_GOLD),
    runs: Number(value('--runs', 0)) || 0,
    tag: value('--tag', ''),
    out: value('--out', ''),
    locale: value('--locale', ''),
    timeoutMs: Number(value('--timeout-ms', 240_000)),
    strictCitation: !argv.includes('--no-strict-citation'),
  };
}

function compactAnswers(responses) {
  return Object.fromEntries(
    Object.entries(responses).map(([id, response]) => [
      id,
      {
        answer: String(response?.answer ?? ''),
        citations: (Array.isArray(response?.citations) ? response.citations : []).map(
          (citation) => ({
            doc: citation?.doc ?? null,
            chunk_id: citation?.chunk_id ?? null,
          }),
        ),
        ...(response?.abstained !== undefined ? { abstained: response.abstained } : {}),
        ...(response?.elapsedMs !== undefined ? { elapsedMs: response.elapsedMs } : {}),
        ...(response?.error ? { error: response.error } : {}),
      },
    ]),
  );
}

function aggregate(runs, gold) {
  const worst = runs.reduce(
    (acc, run) => ({
      accuracy: Math.min(acc.accuracy, run.accuracy),
      citationHitRate: Math.min(acc.citationHitRate, run.citationHitRate),
    }),
    { accuracy: 1, citationHitRate: 1 },
  );
  const perType = {};
  for (const [type, bucket] of Object.entries(runs[0]?.perType ?? {})) {
    const values = runs.map((run) => run.perType[type]?.accuracy ?? 0);
    perType[type] = {
      items: bucket.items,
      min: Math.min(...values),
      mean: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(4)),
    };
  }
  const unstable = [];
  for (const item of gold.items) {
    const verdicts = runs.map(
      (run) => run.details.find((detail) => detail.id === item.id)?.correct,
    );
    if (new Set(verdicts).size > 1) unstable.push(item.id);
  }
  const thresholds = gold.meta?.thresholds ?? {};
  const perTypeProblems = Object.entries(thresholds)
    .filter(([type]) => perType[type])
    .filter(([type, min]) => typeof min === 'number' && perType[type].min < min)
    .map(([type, min]) => `${type} 最差一轮 ${perType[type].min} < ${min}`);
  return {
    runs: runs.length,
    worstAccuracy: worst.accuracy,
    worstCitationHitRate: worst.citationHitRate,
    meanAccuracy: Number(
      (runs.reduce((sum, run) => sum + run.accuracy, 0) / runs.length).toFixed(4),
    ),
    perType,
    unstable,
    perTypeProblems,
  };
}

async function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  const gold = JSON.parse(readFileSync(join(root, args.gold), 'utf8'));
  const paths = resolveEvalPaths(gold, args.out);
  const locale = resolveEvalLocale(gold, args.locale);
  const problems = validateGold(gold);
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`rag-answer-eval: ${problem}\n`);
    process.exit(1);
  }
  if (!args.live) {
    process.stdout.write(`rag-answer-eval: offline schema ok (${gold.items.length} items)\n`);
    return;
  }

  const config = JSON.parse(readFileSync(join(root, 'config/quality-gates.json'), 'utf8'));
  const runs = args.runs || Number(config.rag.stabilityRuns ?? DEFAULT_RUNS);
  const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8014';
  const health = await fetchJson(`${baseUrl}/health`, {}, 10_000);
  const minAccuracy = Number(config.rag.answerMin ?? 0.9);
  const minCitation = Number(config.rag.citationHitMin ?? 0.85);

  const runSummaries = [];
  const answerLog = {};
  for (let run = 1; run <= runs; run += 1) {
    const responses = {};
    for (const item of gold.items) {
      try {
        responses[item.id] = await fetchAnswer(baseUrl, item.q, args.timeoutMs, locale);
      } catch (error) {
        responses[item.id] = { answer: '', citations: [], error: String(error?.message ?? error) };
      }
    }
    answerLog[`run${run}`] = compactAnswers(responses);
    runSummaries.push(summarize(gold.items, responses, { strictCitation: args.strictCitation }));
    const summary = runSummaries.at(-1);
    process.stdout.write(
      `rag-answer-eval: run ${run}/${runs} accuracy=${summary.accuracy} ` +
        `(${summary.correct}/${summary.items}) citation=${summary.citationHitRate} ` +
        `(${summary.citationHits}/${summary.citationScope})\n`,
    );
  }

  const agg = aggregate(runSummaries, gold);
  const misses = [...new Set(runSummaries.flatMap((run) => run.misses.map((miss) => miss.id)))];
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    gold: args.gold,
    ...(args.tag ? { tag: args.tag } : {}),
    ...(locale ? { locale } : {}),
    health,
    strictCitation: args.strictCitation,
    thresholds: {
      accuracy: minAccuracy,
      citationHitRate: minCitation,
      perType: gold.meta?.thresholds ?? null,
      runs,
    },
    ...agg,
    runs: runSummaries.map((run) => ({
      accuracy: run.accuracy,
      correct: run.correct,
      items: run.items,
      citationHitRate: run.citationHitRate,
      citationHits: run.citationHits,
      citationScope: run.citationScope,
      citationWeak: run.citationWeak,
      perType: run.perType,
      misses: run.misses,
    })),
    misses,
    answers: answerLog,
  };
  const status = evalStatus(agg, { accuracy: minAccuracy, citationHitRate: minCitation });

  const reportPath = join(root, paths.report);
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const historyPath = join(root, paths.history);
  mkdirSync(dirname(historyPath), { recursive: true });
  appendFileSync(
    historyPath,
    `${JSON.stringify(
      answerHistoryEntry({
        at: report.generatedAt,
        items: gold.items.length,
        correct: runSummaries.at(-1).correct,
        accuracy: agg.worstAccuracy,
        citationHitRate: agg.worstCitationHitRate,
        accuracyThreshold: minAccuracy,
        citationThreshold: minCitation,
        misses,
        status,
        ...(locale ? { locale } : {}),
        commit: evidenceCommit() ?? undefined,
        ...(health.engine ? { engine: health.engine } : {}),
        ...(args.tag ? { tag: args.tag } : {}),
      }),
    )}\n`,
  );

  process.stdout.write(
    `rag-answer-eval: worst accuracy=${agg.worstAccuracy} mean=${agg.meanAccuracy} ` +
      `citation=${agg.worstCitationHitRate} unstable=${agg.unstable.length} ` +
      `locale=${locale ?? 'default'} → ${paths.report}\n`,
  );
  const failed = status === 'failed';
  if (failed) {
    if (agg.perTypeProblems.length > 0) {
      process.stderr.write(`rag-answer-eval: 分题型未达标 ${agg.perTypeProblems.join('；')}\n`);
    }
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
