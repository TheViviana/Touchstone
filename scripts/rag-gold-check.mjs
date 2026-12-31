/**
 * 金样（tests/fixtures/rag2/gold_set_v3.json 与英文派生 gold_set_v3_en.json）离线校验与语料锁维护。
 *
 * 目的：v3 起题库扩到 60 题，题目必须能在语料里找到出处，而不是凭印象写答案键。
 * - 结构：题数、分题型配额、ID 唯一、字段形状；
 * - 语料：doc 路径存在且不越界；evidence.quote 必须在原文里（空白与 markdown 强调符归一后）；
 * - 答案键：每个语义组至少有一支能在该题证据或原文里找到，防止凭空造键；
 * - 英文金样同跑上述校验；仅 5 题英文判据在纯中文原文无锚点的历史遗留登记在
 *   EN_KNOWN_CONTENT_EXCEPTIONS，只豁免「答案组在原文找不到依据」；
 * - 语料锁：记录每篇文档 sha256 与字符数，评测前校验，避免「语料换了、数字还在比」。
 *
 * 语料根目录不写死在仓库里：用 `--corpus` 或 `TOUCHSTONE_GOLD_CORPUS` 指定。
 * 没有语料时只做结构与锁校验，明确打印「跳过内容校验」，不伪装成通过。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, relative, resolve } from 'node:path';

const GOLD_PATH = 'tests/fixtures/rag2/gold_set_v3.json';
const EN_GOLD_PATH = 'tests/fixtures/rag2/gold_set_v3_en.json';
const LOCK_PATH = 'tests/fixtures/rag2/corpus.lock.json';
const EXPECTED_COUNTS = { fact: 30, multi: 12, bait: 8, refuse: 10 };
const EXPECTED_TOTAL = 60;

/**
 * 英文金样内容校验的登记遗留（CL-389）：这 5 题的英文判据是中文答案的翻译，
 * 而金样只期望中文语料文档，英文写法在原文里找不到字面锚点。
 * 只豁免「答案组在原文找不到依据」一项：结构、doc 存在性、引文命中照常报错。
 * 整改方向是 `doc` 增补对应英文版文档（`06-语义化版本/语义化版本2.0.0-英文.md`、
 * `05-Twelve-Factor/更新稿-英文/build-release-run.md`、`backing-services.md`）并补足写法，
 * 修复后必须从这里移除；仍留在表里会提示「例外未触发」。
 */
export const EN_KNOWN_CONTENT_EXCEPTIONS = {
  F10: '原题只期望 05-Twelve-Factor/中文经典版/05-构建发布运行.md，英文判据 timestamp/incrementing number 在中文原文无英文锚点',
  F19: '原题只期望 05-Twelve-Factor/中文经典版/04-后端服务.md，英文判据 configuration/config 在中文原文无英文锚点',
  F23: '原题只期望 06-语义化版本/语义化版本2.0.0-中文.md，英文判据 leading zero/pad with zero 在中文原文无英文锚点（英文版写作 leading zeroes）',
  F25: '原题只期望 06-语义化版本/语义化版本2.0.0-中文.md，英文判据 initial development/not stable 在中文原文无英文锚点',
  F26: '原题只期望 06-语义化版本/语义化版本2.0.0-中文.md，英文判据 ignored/same precedence/precedence 在中文原文无英文锚点',
};

function fail(problems, message) {
  problems.push(message);
}

/** 归一：去空白与 markdown 强调符；保留大小写与标点，避免把不同事实抹平。 */
function normalizeText(text) {
  return String(text ?? '')
    .replace(/\s+/g, '')
    .replace(/[*_`]/g, '');
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function listMarkdown(root, base = root, out = []) {
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(base, entry.name);
    if (entry.isDirectory()) listMarkdown(root, full, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(relative(root, full).split('\\').join('/'));
    }
  }
  return out.sort();
}

export function buildLock(root) {
  const docs = listMarkdown(root).map((path) => {
    const raw = readFileSync(join(root, path));
    const text = raw.toString('utf8');
    return {
      path,
      sha256: createHash('sha256').update(raw).digest('hex').slice(0, 16),
      chars: text.length,
    };
  });
  return {
    root_hint: root,
    generated_at: new Date().toISOString(),
    docs: docs.length,
    chars: docs.reduce((sum, doc) => sum + doc.chars, 0),
    files: docs,
  };
}

export function checkGold(gold, options = {}) {
  const problems = [];
  const warnings = [];
  const items = Array.isArray(gold?.items) ? gold.items : [];
  const allowAnswerKeyMiss = new Set(Object.keys(options.answerKeyMissAllowlist ?? {}));
  const exceptionsTriggered = new Set();
  if (items.length !== EXPECTED_TOTAL) {
    fail(problems, `题数应为 ${EXPECTED_TOTAL}，实际 ${items.length}`);
  }
  const counts = {};
  const ids = new Set();
  for (const item of items) {
    counts[item.type] = (counts[item.type] ?? 0) + 1;
    if (!item.id) fail(problems, '存在缺少 id 的题目');
    else if (ids.has(item.id)) fail(problems, `ID 重复：${item.id}`);
    else ids.add(item.id);
    if (!item.q || !String(item.q).trim()) fail(problems, `${item.id} 缺少 q`);
    if (!['fact', 'multi', 'bait', 'refuse'].includes(item.type)) {
      fail(problems, `${item.id} type 非法：${item.type}`);
    }
    if (item.type === 'fact' || item.type === 'multi') {
      const docs = Array.isArray(item.doc) ? item.doc : [];
      if (docs.length === 0) fail(problems, `${item.id} 缺少期望文档`);
      if (!Array.isArray(item.keys) || item.keys.length === 0) {
        fail(problems, `${item.id} 缺少检索 keys`);
      }
    }
    if (item.type === 'refuse') {
      if (!Array.isArray(item.keys) || item.keys.length !== 0) {
        fail(problems, `${item.id}（refuse）keys 必须为空`);
      }
      if (!Array.isArray(item.neg_keys) || item.neg_keys.length === 0) {
        fail(problems, `${item.id}（refuse）缺少 neg_keys`);
      }
    }
    if (item.type === 'bait' || item.type === 'fact' || item.type === 'multi') {
      if (!Array.isArray(item.answer_keys) || item.answer_keys.length === 0) {
        fail(problems, `${item.id} 缺少 answer_keys`);
      }
    }
    if (item.answer_keys !== undefined) {
      const valid =
        Array.isArray(item.answer_keys) &&
        item.answer_keys.every((group) => Array.isArray(group) && group.length > 0);
      if (!valid) fail(problems, `${item.id} answer_keys 必须是 list[list[str]]`);
    }
    if (Array.isArray(item.evidence)) {
      for (const entry of item.evidence) {
        if (!entry?.doc || !entry?.quote) fail(problems, `${item.id} evidence 缺 doc/quote`);
      }
    }
  }
  for (const [type, expected] of Object.entries(EXPECTED_COUNTS)) {
    if ((counts[type] ?? 0) !== expected) {
      fail(problems, `题型 ${type} 应为 ${expected}，实际 ${counts[type] ?? 0}`);
    }
  }

  const corpusRoot = options.corpusRoot ?? null;
  if (!corpusRoot) {
    warnings.push(
      '未提供语料根目录（--corpus / TOUCHSTONE_GOLD_CORPUS），跳过引文与答案键内容校验',
    );
    return { problems, warnings, checkedContent: false, counts };
  }
  if (!existsSync(corpusRoot)) {
    fail(problems, `语料根目录不存在：${corpusRoot}`);
    return { problems, warnings, checkedContent: false, counts };
  }

  const root = resolve(corpusRoot);
  const cache = new Map();
  const textOf = (docPath) => {
    const full = resolve(root, docPath);
    const rel = relative(root, full);
    if (rel.startsWith('..') || rel === '' || normalize(rel).startsWith('..')) {
      fail(problems, `doc 越界：${docPath}`);
      return null;
    }
    if (!existsSync(full) || !statSync(full).isFile()) {
      fail(problems, `doc 不存在：${docPath}`);
      return null;
    }
    if (!cache.has(full)) cache.set(full, normalizeText(readFileSync(full, 'utf8')));
    return cache.get(full);
  };

  for (const item of items) {
    const docs = Array.isArray(item.doc) ? item.doc.filter((doc) => doc !== '跨文档') : [];
    const texts = [];
    for (const doc of docs) {
      const text = textOf(doc);
      if (text !== null) texts.push(text);
    }
    if (Array.isArray(item.evidence)) {
      for (const entry of item.evidence) {
        const text = textOf(entry.doc);
        if (text === null) continue;
        if (!text.includes(normalizeText(entry.quote))) {
          fail(problems, `${item.id} 引文在 ${entry.doc} 中找不到：${entry.quote.slice(0, 40)}…`);
        }
        texts.push(text);
      }
    }
    if (docs.length > 0 && !Array.isArray(item.evidence) && item.since === 'v3') {
      warnings.push(`${item.id} 是 v3 新题但缺少 evidence`);
    }
    if (docs.length > 0 && texts.length === 0) continue;
    if (docs.length === 0) continue;
    // 答案键与运行期评分一致：大小写不敏感（脚本会把答案与来源统一转小写）。
    const haystack = texts.join('\n').toLowerCase();
    for (const group of item.answer_keys ?? []) {
      const hit = group.some((key) => haystack.includes(normalizeText(key).toLowerCase()));
      if (!hit) {
        if (allowAnswerKeyMiss.has(item.id)) {
          exceptionsTriggered.add(item.id);
          continue;
        }
        fail(problems, `${item.id} 的答案组 [${group.join(' / ')}] 在原文中找不到依据`);
      }
    }
  }
  for (const id of allowAnswerKeyMiss) {
    if (!exceptionsTriggered.has(id)) {
      warnings.push(`${id} 的登记遗留例外未触发，请从 EN_KNOWN_CONTENT_EXCEPTIONS 移除`);
    }
  }
  return {
    problems,
    warnings,
    checkedContent: true,
    counts,
    exceptionsTriggered: exceptionsTriggered.size,
  };
}

function checkLock(lock, corpusRoot, problems) {
  if (!existsSync(LOCK_PATH)) {
    fail(problems, `缺少语料锁：${LOCK_PATH}（用 --update-lock 生成）`);
    return;
  }
  const current = readJson(LOCK_PATH);
  if (current.docs !== lock.docs) {
    fail(problems, `语料篇数变化：锁 ${current.docs}，当前 ${lock.docs}`);
  }
  const byPath = new Map((current.files ?? []).map((file) => [file.path, file]));
  for (const file of lock.files) {
    const locked = byPath.get(file.path);
    if (!locked) fail(problems, `语料新增未入锁：${file.path}`);
    else if (locked.sha256 !== file.sha256) fail(problems, `语料内容变化：${file.path}`);
  }
  for (const path of byPath.keys()) {
    if (!lock.files.some((file) => file.path === path)) {
      fail(problems, `语料缺失：${path}`);
    }
  }
}

function main() {
  const argv = process.argv.slice(2);
  const corpusArg = argv.includes('--corpus') ? argv[argv.indexOf('--corpus') + 1] : undefined;
  const corpusRoot = corpusArg ?? process.env.TOUCHSTONE_GOLD_CORPUS;
  const updateLock = argv.includes('--update-lock');
  const gold = readJson(GOLD_PATH);
  const enGold = readJson(EN_GOLD_PATH);
  const problems = [];

  if (updateLock) {
    if (!corpusRoot) {
      process.stderr.write(
        'rag-gold-check: --update-lock 需要 --corpus 或 TOUCHSTONE_GOLD_CORPUS\n',
      );
      process.exit(1);
    }
    const lock = buildLock(resolve(corpusRoot));
    writeFileSync(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`);
    process.stdout.write(
      `rag-gold-check: 语料锁已写入 ${lock.docs} 篇 / ${lock.chars} 字 → ${LOCK_PATH}\n`,
    );
    return;
  }

  const result = checkGold(gold, { corpusRoot });
  problems.push(...result.problems);
  const enResult = checkGold(enGold, {
    corpusRoot,
    answerKeyMissAllowlist: EN_KNOWN_CONTENT_EXCEPTIONS,
  });
  problems.push(...enResult.problems.map((problem) => `[英文金样] ${problem}`));
  if (corpusRoot && existsSync(corpusRoot)) {
    checkLock(buildLock(resolve(corpusRoot)), corpusRoot, problems);
  }
  const warnings = [
    ...result.warnings,
    ...enResult.warnings.map((warning) => `[英文金样] ${warning}`),
  ];
  for (const warning of warnings) process.stderr.write(`rag-gold-check: 提示 ${warning}\n`);
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`rag-gold-check: ${problem}\n`);
    process.exit(1);
  }
  const summary = (counts) =>
    Object.entries(counts)
      .map(([type, count]) => `${type}=${count}`)
      .join(' ');
  process.stdout.write(
    `rag-gold-check: ok（${EXPECTED_TOTAL} 题；${summary(result.counts)}；内容校验 ${result.checkedContent ? '已执行' : '跳过'}）\n`,
  );
  const exceptionTotal = Object.keys(EN_KNOWN_CONTENT_EXCEPTIONS).length;
  const exceptionSummary = enResult.checkedContent
    ? `登记遗留例外 ${enResult.exceptionsTriggered ?? 0}/${exceptionTotal} 条命中`
    : `登记遗留例外 ${exceptionTotal} 条（无语料不核对）`;
  process.stdout.write(
    `rag-gold-check: 英文金样 ok（${EXPECTED_TOTAL} 题；${summary(enResult.counts)}；内容校验 ${
      enResult.checkedContent ? '已执行' : '跳过'
    }；${exceptionSummary}）\n`,
  );
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main();
}
