/**
 * 多形态独立留出集（holdout）核心纯函数与冻结/保真/基线逻辑。
 * 由 `scripts/holdout-eval.mjs` 与 `tests/contract/holdout-eval.test.mjs` 复用。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const DEFAULT_SAMPLE_ROOT = '.touchstone-bench/holdout';
export const DEFAULT_LOCK = 'tests/fixtures/holdout/holdout.lock.json';
export const DEFAULT_BASELINE = 'docs/baselines/holdout-baseline.json';
export const DEFAULT_HISTORY = 'docs/baselines/holdout-history.jsonl';
export const CONTENT_TYPES = [
  'text',
  'ocr',
  'formula',
  'table',
  'figure',
  'long-book',
  'freshness',
];
const ITEM_TYPES = ['fact', 'multi', 'bait', 'refuse'];
const LANGS = ['zh-Hans', 'zh-Hant', 'en'];
const NEGATION_MARKERS = new Set(['错误', '不正确', 'incorrect', '不是', '并非', '没有', '尚未']);

function sha256Text(text) {
  return createHash('sha256').update(text).digest('hex');
}
export function sha256File(path) {
  return sha256Text(readFileSync(path));
}
export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
/** 证据引文与答案键校验口径：忽略空白与 Markdown 强调符，避免导入排版差异造成假阴性。 */
export function normalizeForMatch(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\s*_`]/g, '');
}
export function rate(numerator, denominator) {
  return denominator === 0 ? null : Number((numerator / denominator).toFixed(4));
}
function loadCorpusTexts(sampleRoot) {
  const dir = join(sampleRoot, 'corpus');
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) return { texts: new Map(), manifest: null };
  const manifest = readJson(manifestPath);
  const texts = new Map();
  for (const entry of manifest.entries ?? []) {
    if (!entry.review?.published) continue;
    const file = join(sampleRoot, entry.corpusFile);
    if (!existsSync(file)) continue;
    const doc = readJson(file);
    texts.set(`${entry.docId}.md`, {
      text: String(doc.pageContent ?? ''),
      sampleId: entry.sampleId,
    });
  }
  return { texts, manifest };
}

function expectedText(sampleRoot, doc) {
  const path = join(sampleRoot, doc);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function validateItem(item, index, problems, options) {
  const label = item?.id || `items[${index}]`;
  if (!item || typeof item !== 'object') {
    problems.push(`${label}: 不是对象`);
    return;
  }
  if (typeof item.id !== 'string' || !/^H-[A-Z0-9-]+$/.test(item.id))
    problems.push(`${label}: id 必须以 H- 开头`);
  if (!ITEM_TYPES.includes(item.type)) problems.push(`${label}: type 非法 ${item.type}`);
  if (!CONTENT_TYPES.includes(item.contentType))
    problems.push(`${label}: contentType 非法 ${item.contentType}`);
  if (!LANGS.includes(item.lang)) problems.push(`${label}: lang 非法 ${item.lang}`);
  if (!Array.isArray(item.doc)) problems.push(`${label}: doc 必须是数组`);
  if (!Array.isArray(item.keys) || item.keys.some((key) => typeof key !== 'string'))
    problems.push(`${label}: keys 必须是字符串数组`);
  if (typeof item.q !== 'string' || item.q.trim() === '') problems.push(`${label}: q 不能为空`);

  if (item.availability !== undefined && item.availability !== 'corpus-missing')
    problems.push(`${label}: availability 只允许 corpus-missing`);
  if (
    item.availability === 'corpus-missing' &&
    (!item.availabilityReason || !Array.isArray(item.doc) || item.doc.length !== 0)
  )
    problems.push(`${label}: corpus-missing 需说明 availabilityReason 且 doc 为空数组`);

  if (item.type === 'refuse') {
    if (item.answer_keys !== undefined) problems.push(`${label}: refuse 不应有 answer_keys`);
    if (!Array.isArray(item.neg_keys) || item.neg_keys.length === 0)
      problems.push(`${label}: refuse 必须有 neg_keys`);
    if (item.keys?.length) problems.push(`${label}: refuse 的 keys 必须为空`);
    return;
  }
  if (!Array.isArray(item.answer_keys) || item.answer_keys.length === 0) {
    problems.push(`${label}: 缺少 answer_keys`);
    return;
  }
  for (const [groupIndex, group] of item.answer_keys.entries()) {
    if (!Array.isArray(group) || group.length === 0 || group.some((key) => typeof key !== 'string'))
      problems.push(`${label}: answer_keys[${groupIndex}] 必须是非空字符串数组`);
  }
  if (!Array.isArray(item.evidence) || item.evidence.length === 0) {
    problems.push(`${label}: 缺少 evidence`);
    return;
  }
  if (!options.checkContent) return;
  const haystack = [];
  for (const [evIndex, evidence] of item.evidence.entries()) {
    if (!evidence || typeof evidence.doc !== 'string' || typeof evidence.quote !== 'string') {
      problems.push(`${label}: evidence[${evIndex}] 缺少 doc/quote`);
      continue;
    }
    let text = null;
    if (evidence.doc.startsWith('expected/')) {
      text = expectedText(options.sampleRoot, evidence.doc);
      if (text === null) problems.push(`${label}: 期望金样不存在 ${evidence.doc}`);
    } else if (options.corpusTexts?.has(evidence.doc)) {
      text = options.corpusTexts.get(evidence.doc).text;
    } else {
      problems.push(`${label}: 语料缺少 ${evidence.doc}`);
    }
    if (text === null) continue;
    if (!normalizeForMatch(text).includes(normalizeForMatch(evidence.quote)))
      problems.push(`${label}: 引文不在 ${evidence.doc}：${evidence.quote.slice(0, 40)}`);
    haystack.push(normalizeForMatch(text));
  }
  const hay = haystack.join('\n');
  for (const [groupIndex, group] of item.answer_keys.entries()) {
    const negationOnly = item.type === 'bait' && group.every((key) => NEGATION_MARKERS.has(key));
    if (negationOnly) continue;
    if (!group.some((key) => hay.includes(normalizeForMatch(key))))
      problems.push(`${label}: answer_keys[${groupIndex}] 未在证据中出现`);
  }
}

function applyEdit(text, edit) {
  const kind = edit.kind;
  if (kind === 'replace') {
    const oldText = edit.oldText ?? edit.anchorText;
    if (!oldText || !text.includes(oldText)) throw new Error(`replace 锚点不存在：${oldText}`);
    return text.replace(oldText, edit.newText);
  }
  if (kind === 'insert-before') {
    if (!text.includes(edit.anchorText))
      throw new Error(`insert-before 锚点不存在：${edit.anchorText}`);
    return text.replace(edit.anchorText, `${edit.newText}\n${edit.anchorText}`);
  }
  if (kind === 'insert-after') {
    const anchor = edit.anchorText ?? edit.oldText;
    if (!anchor || !text.includes(anchor)) throw new Error(`insert-after 锚点不存在：${anchor}`);
    return text.replace(anchor, `${anchor}\n${edit.newText}`);
  }
  throw new Error(`未知编辑类型：${kind}`);
}

function validateScenario(scenario, index, problems, options) {
  const label = scenario?.id || `scenarios[${index}]`;
  if (!scenario || typeof scenario !== 'object') {
    problems.push(`${label}: 不是对象`);
    return;
  }
  if (typeof scenario.id !== 'string' || !scenario.id.startsWith('H-'))
    problems.push(`${label}: id 必须以 H- 开头`);
  if (scenario.contentType !== 'freshness') problems.push(`${label}: contentType 必须是 freshness`);
  if (!Array.isArray(scenario.doc) || scenario.doc.length === 0)
    problems.push(`${label}: doc 不能为空`);
  if (!Array.isArray(scenario.edits) || scenario.edits.length === 0)
    problems.push(`${label}: edits 不能为空`);
  for (const key of ['qaBefore', 'qaAfter']) {
    if (!Array.isArray(scenario[key]) || scenario[key].length === 0)
      problems.push(`${label}: ${key} 不能为空`);
  }
  if (
    !Array.isArray(scenario.evaluation?.mustContain) ||
    scenario.evaluation.mustContain.length === 0
  )
    problems.push(`${label}: evaluation.mustContain 不能为空`);
  if (!options.checkContent || !scenario.sourceFile) return;
  const sourcePath = join(options.sampleRoot, scenario.sourceFile);
  if (!existsSync(sourcePath)) {
    problems.push(`${label}: 源文件不存在 ${scenario.sourceFile}`);
    return;
  }
  try {
    let after = readFileSync(sourcePath, 'utf8');
    for (const edit of scenario.edits) after = applyEdit(after, edit);
    for (const required of scenario.evaluation.mustContain) {
      if (!after.includes(required)) problems.push(`${label}: 编辑后缺少 mustContain ${required}`);
    }
  } catch (error) {
    problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** 校验 holdout 结构；本地样本存在时同时校验引文、答案键与场景编辑。 */
export function validateHoldout(gold, options = {}) {
  const sampleRoot = resolve(options.sampleRoot ?? DEFAULT_SAMPLE_ROOT);
  const localPresent = existsSync(join(sampleRoot, 'corpus', 'manifest.json'));
  const { texts: corpusTexts } = localPresent ? loadCorpusTexts(sampleRoot) : { texts: new Map() };
  const checkContent = options.checkContent ?? localPresent;
  const problems = [];
  const meta = gold?.meta;
  if (!meta || typeof meta !== 'object')
    return { ok: false, problems: ['缺少 meta'], checkedContent: false };
  if (meta.frozen !== true) problems.push('meta.frozen 必须为 true');
  if (meta.notForTuning !== true) problems.push('meta.notForTuning 必须为 true');
  if (meta.thresholds !== null) problems.push('P0-1 阶段 meta.thresholds 必须为 null（不设阈值）');
  if (!Array.isArray(meta.contentTypes)) problems.push('meta.contentTypes 必须是数组');
  if (!Array.isArray(gold.items) || gold.items.length === 0) problems.push('items 不能为空');
  if (!Array.isArray(gold.scenarios)) problems.push('scenarios 必须是数组');

  const items = gold.items ?? [];
  const scenarios = gold.scenarios ?? [];
  const ids = new Set();
  const byType = {};
  const byContentType = {};
  let unavailable = 0;
  for (const [index, item] of items.entries()) {
    validateItem(item, index, problems, { sampleRoot, corpusTexts, checkContent });
    if (ids.has(item?.id)) problems.push(`重复 id：${item?.id}`);
    ids.add(item?.id);
    byType[item?.type] = (byType[item?.type] ?? 0) + 1;
    byContentType[item?.contentType] = (byContentType[item?.contentType] ?? 0) + 1;
    if (item?.availability === 'corpus-missing') unavailable += 1;
  }
  for (const [index, scenario] of scenarios.entries()) {
    validateScenario(scenario, index, problems, { sampleRoot, checkContent });
    if (ids.has(scenario?.id)) problems.push(`重复 id：${scenario?.id}`);
    ids.add(scenario?.id);
  }
  const counts = meta.counts ?? {};
  if (counts.items !== items.length)
    problems.push(`counts.items 不符：${counts.items} != ${items.length}`);
  if (counts.scenarios !== scenarios.length)
    problems.push(`counts.scenarios 不符：${counts.scenarios} != ${scenarios.length}`);
  for (const type of ITEM_TYPES) {
    if ((counts.byType?.[type] ?? 0) !== (byType[type] ?? 0))
      problems.push(`counts.byType.${type} 不符`);
  }
  for (const contentType of CONTENT_TYPES) {
    if (contentType === 'freshness') continue;
    if ((counts.byContentType?.[contentType] ?? 0) !== (byContentType[contentType] ?? 0))
      problems.push(`counts.byContentType.${contentType} 不符`);
  }
  if (counts.unavailable !== unavailable) problems.push(`counts.unavailable 不符`);
  return { ok: problems.length === 0, problems, checkedContent: checkContent };
}

/** 冻结锁校验：题集哈希/字节数/计数、语料逐篇哈希、样本清单哈希、dev 金样未被改动。 */
export function checkFreeze(options = {}) {
  const lockPath = resolve(options.lockPath ?? DEFAULT_LOCK);
  const problems = [];
  const notes = [];
  if (!existsSync(lockPath)) return { ok: false, problems: [`冻结锁不存在：${lockPath}`], notes };
  const lock = readJson(lockPath);
  if (lock.frozen !== true) problems.push('lock.frozen 必须为 true');
  if (lock.notForTuning !== true) problems.push('lock.notForTuning 必须为 true');
  const sampleRoot = resolve(options.sampleRoot ?? DEFAULT_SAMPLE_ROOT);
  const holdoutPath = resolve(lock.holdout?.path ?? join(sampleRoot, 'holdout-v1.json'));
  let holdout = null;
  if (!existsSync(holdoutPath)) {
    notes.push(`本机 holdout 题集不存在（${lock.holdout?.path}），跳过题集哈希/内容校验`);
  } else {
    holdout = readJson(holdoutPath);
    const hash = sha256File(holdoutPath);
    if (hash !== lock.holdout?.sha256) problems.push('holdout 文件 sha256 与冻结锁不一致');
    const bytes = readFileSync(holdoutPath).length;
    if (bytes !== lock.holdout?.bytes) problems.push('holdout 文件字节数与冻结锁不一致');
    const items = holdout.items ?? [];
    const scenarios = holdout.scenarios ?? [];
    if (items.length !== lock.holdout?.items) problems.push('holdout 题量与冻结锁不一致');
    if (scenarios.length !== lock.holdout?.scenarios) problems.push('holdout 场景数与冻结锁不一致');
    const byType = {};
    const byContentType = {};
    let unavailable = 0;
    for (const item of items) {
      byType[item.type] = (byType[item.type] ?? 0) + 1;
      byContentType[item.contentType] = (byContentType[item.contentType] ?? 0) + 1;
      if (item.availability === 'corpus-missing') unavailable += 1;
    }
    const counts = lock.holdout?.counts ?? {};
    if (JSON.stringify(counts.byType) !== JSON.stringify(byType))
      problems.push('holdout 分型计数与锁不一致');
    if (JSON.stringify(counts.byContentType) !== JSON.stringify(byContentType))
      problems.push('holdout 内容类型计数与锁不一致');
    if (counts.unavailable !== unavailable) problems.push('holdout unavailable 计数与锁不一致');
  }
  const corpusDir = join(sampleRoot, 'corpus');
  if (existsSync(corpusDir)) {
    const files = lock.corpus?.files ?? [];
    if (files.length !== lock.corpus?.docs) problems.push('lock.corpus.docs 与 files 数量不一致');
    let chars = 0;
    for (const entry of files) {
      const path = join(sampleRoot, entry.path);
      if (!existsSync(path)) {
        problems.push(`语料文件不存在：${entry.path}`);
        continue;
      }
      if (sha256File(path) !== entry.sha256) problems.push(`语料哈希变化：${entry.path}`);
      const doc = readJson(path);
      const actualChars = Array.from(String(doc.pageContent ?? '')).length;
      if (actualChars !== entry.chars) problems.push(`语料字符数变化：${entry.path}`);
      chars += actualChars;
    }
    if (chars !== lock.corpus?.chars) problems.push('lock.corpus.chars 与语料不一致');
    const manifestPath = join(corpusDir, 'manifest.json');
    if (existsSync(manifestPath) && sha256File(manifestPath) !== lock.corpus?.manifestSha256)
      problems.push('corpus/manifest.json 哈希变化');
  } else {
    notes.push('本机语料目录不存在，跳过语料锁校验');
  }
  const sampleManifest = join(sampleRoot, 'manifest.json');
  if (existsSync(sampleManifest) && sha256File(sampleManifest) !== lock.samples?.sha256)
    problems.push('样本清单 manifest.json 哈希变化');
  const devGold = lock.devGold;
  if (options.checkDevGold !== false && devGold) {
    const checks = [
      [devGold.gold, devGold.sha256],
      [devGold.lockSha256 && 'tests/fixtures/rag2/corpus.lock.json', devGold.lockSha256],
      [devGold.enSha256 && 'tests/fixtures/rag2/gold_set_v3_en.json', devGold.enSha256],
    ];
    for (const [path, expected] of checks) {
      if (!path || !expected) continue;
      if (!existsSync(path)) problems.push(`dev 金样缺失：${path}`);
      else if (sha256File(path) !== expected) problems.push(`dev 金样被改动：${path}`);
    }
  }
  return { ok: problems.length === 0, problems, notes, lock, holdout, holdoutPath, sampleRoot };
}

/** 字符级编辑距离与 CER（OCR 文本保真）。 */
export function editDistance(a, b) {
  const left = Array.from(a);
  const right = Array.from(b);
  let prev = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(prev[j] + 1, current[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = current;
  }
  return prev[right.length];
}
export function computeCer(expected, actual) {
  const expectedChars = Array.from(String(expected ?? ''));
  const actualChars = Array.from(String(actual ?? ''));
  if (expectedChars.length === 0) return null;
  return Number(
    (editDistance(expectedChars.join(''), actualChars.join('')) / expectedChars.length).toFixed(4),
  );
}

function parseExpectedTableCells(markdown) {
  const headerWords = new Set([
    '序号',
    '一级维度',
    '二级指标',
    '分值',
    '等级',
    '说明',
    '指标',
    '姓名',
    '机构',
    '标签',
    '排名',
  ]);
  const cells = [];
  for (const line of markdown.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || /^\|[\s\-:|]+\|$/.test(trimmed)) continue;
    for (const raw of trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|')) {
      const cell = raw.trim();
      if (cell && !headerWords.has(cell)) cells.push(cell);
    }
  }
  return [...new Set(cells)];
}

/** 导入/发布保真指标：实际发布语料（corpus JSON）对比人工金样。 */
export function computeImportMetrics(sampleRoot = DEFAULT_SAMPLE_ROOT) {
  const root = resolve(sampleRoot);
  const manifestPath = join(root, 'corpus', 'manifest.json');
  if (!existsSync(manifestPath)) return { available: false, reason: '缺少 corpus/manifest.json' };
  const manifest = readJson(manifestPath);
  const bySample = new Map();
  for (const entry of manifest.entries ?? []) {
    if (!entry.review?.published) continue;
    const file = join(root, entry.corpusFile);
    if (!existsSync(file)) continue;
    bySample.set(entry.sampleId, {
      docId: `${entry.docId}.md`,
      text: String(readJson(file).pageContent ?? ''),
    });
  }
  const metrics = {};
  const expectedDir = join(root, 'expected');
  const formulaPath = join(expectedDir, 'formula-cryptography-notes.json');
  if (existsSync(formulaPath) && bySample.has('formula-cryptography-notes')) {
    const expected = readJson(formulaPath);
    const hay = normalizeForMatch(bySample.get('formula-cryptography-notes').text);
    const formulas = expected.formulas ?? [];
    const hits = formulas.filter((formula) => {
      const needle = normalizeForMatch(String(formula.latex ?? '').replace(/\$/g, ''));
      return needle !== '' && hay.includes(needle);
    }).length;
    metrics.formulaFidelity = {
      value: rate(hits, formulas.length),
      matched: hits,
      total: formulas.length,
      method: 'selected formulas LaTeX 归一化后出现在发布语料',
    };
  }
  const figurePath = join(expectedDir, 'figure-caict-computing-2026.json');
  if (existsSync(figurePath) && bySample.has('figure-caict-computing-2026')) {
    const expected = readJson(figurePath);
    const hay = normalizeForMatch(bySample.get('figure-caict-computing-2026').text);
    const figures = expected.figures ?? [];
    const captions = figures.filter((figure) =>
      hay.includes(normalizeForMatch(figure.caption)),
    ).length;
    const sources = figures.filter(
      (figure) => figure.source && hay.includes(normalizeForMatch(figure.source)),
    ).length;
    metrics.figureCaptionFidelity = {
      value: rate(captions, figures.length),
      captionsMatched: captions,
      sourcesMatched: sources,
      total: figures.length,
      method: '图注/来源归一化后出现在发布语料',
    };
  }
  const tableMdPath = join(expectedDir, 'table-cda-talent-2026.md');
  if (existsSync(tableMdPath) && bySample.has('table-cda-talent-2026')) {
    const cells = parseExpectedTableCells(readFileSync(tableMdPath, 'utf8'));
    const hay = normalizeForMatch(bySample.get('table-cda-talent-2026').text);
    const matched = cells.filter((cell) => hay.includes(normalizeForMatch(cell))).length;
    metrics.tableFidelity = {
      value: rate(matched, cells.length),
      matched,
      total: cells.length,
      method: '期望表格单元格归一化后出现在发布语料',
    };
  }
  const ocrMdPath = join(expectedDir, 'ocr-ccid-2026.md');
  if (existsSync(ocrMdPath)) {
    const actual = bySample.get('ocr-ccid-2026');
    metrics.ocrCer = actual
      ? { value: computeCer(readFileSync(ocrMdPath, 'utf8'), actual.text), method: '字符级 CER' }
      : { value: null, reason: '当前产品无 OCR 导入产物（corpus 缺少 ocr-ccid-2026）' };
  }
  return { available: true, metrics };
}

export function historyLine(report, commit) {
  return {
    at: report.generatedAt,
    tag: report.tag,
    commit: commit ?? null,
    status: report.status,
    runs: report.runs.length,
    items: report.summary.items,
    unavailable: report.summary.unavailable,
    accuracy: report.summary.accuracy,
    citationHitRate: report.summary.citationHitRate,
    refuseAccuracy: report.summary.refuseAccuracy,
    byContentType: report.summary.byContentType,
  };
}

/** 历史追加校验：只允许合法 JSONL，每条带 at/tag/status 且 commit 可追溯（允许 null 仅离线）。 */
export function validateHistory(lines) {
  const problems = [];
  for (const [index, line] of lines.entries()) {
    if (typeof line !== 'string' || line.trim() === '') continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      problems.push(`history 第 ${index + 1} 行不是 JSON`);
      continue;
    }
    if (typeof row.at !== 'string' || typeof row.tag !== 'string')
      problems.push(`history 第 ${index + 1} 行缺少 at/tag`);
    if (!['recorded', 'not_run', 'passed', 'failed'].includes(row.status))
      problems.push(`history 第 ${index + 1} 行 status 非法`);
    if (row.status === 'recorded' && !row.commit)
      problems.push(`history 第 ${index + 1} 行 recorded 但缺少 commit`);
  }
  return problems;
}

export function writeBaseline({ gold, lock, freeze, importMetrics, liveReport }) {
  const measured = liveReport?.summary ?? null;
  const baseline = {
    generatedAt: new Date().toISOString(),
    status: measured ? 'recorded' : 'not_run',
    reason: measured ? null : '本机未运行 oMLX live 评测（无生成端点或未执行 --run/--score）',
    holdout: {
      version: gold.meta.version,
      path: lock.holdout.path,
      sha256: lock.holdout.sha256,
      items: lock.holdout.items,
      scenarios: lock.holdout.scenarios,
      counts: lock.holdout.counts,
    },
    corpus: {
      docs: lock.corpus.docs,
      chars: lock.corpus.chars,
      lockSha256: sha256File(resolve(DEFAULT_LOCK)),
    },
    environment: measured
      ? {
          engine: 'builtin',
          rankMode: 'fast',
          rerank: false,
          crossLingual: false,
          temperature: 0,
          runs: liveReport.runs.length,
        }
      : null,
    metrics: {
      live: measured
        ? {
            runs: liveReport.runs.length,
            stability: liveReport.stability,
            overall: liveReport.summary,
          }
        : { value: null, reason: 'not_run' },
      import: importMetrics.available
        ? importMetrics.metrics
        : { available: false, reason: importMetrics.reason },
      freshness: {
        scenarios: gold.scenarios.length,
        status: 'offline-validated',
        note: '编辑与 mustContain 已离线校验；live 新鲜度问答随 P0-3 常青闭环运行',
      },
    },
    thresholds: null,
    notes: [
      '60 题 v3 dev 集保持不动，仅作开发迭代；holdout 不用于调参。',
      'ocr 题因当前产品导入器不支持图片且无 OCR 引擎标 corpus-missing，单列 unavailable 不混入准确率分母；TXT 样本已在 CL-437 激活。',
      'P0-1 不设阈值；阈值待基线后由 P0-4 写入 Prompt.md 第七节与 docs/baselines。',
    ],
    freeze: { ok: freeze.ok, notes: freeze.notes },
  };
  writeJson(resolve(DEFAULT_BASELINE), baseline);
  return baseline;
}
