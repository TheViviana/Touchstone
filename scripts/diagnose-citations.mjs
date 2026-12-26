#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * 答案级评测引用 miss 诊断：读取最新的 `reports/rag-answer-eval.json`（或显式 --report），
 * 对照 `docs/baselines/rag-answer-history.jsonl` 最后一行与金样，把每条引用未命中的题
 * 输出为 `id | question | expected[] | actualCited[] | retrievedTop5[] | 归类`，并统计三类占比：
 * - 编号漂移：引用了期望文档，但块序号相差 1；
 * - 多引：期望文档已命中，但混入了无关引用；
 * - 未召回：期望文档既不在引用里，也不在检索 top5 里（报告未记录 top5 时按未命中引用归类）。
 */

const DEFAULT_REPORT = 'reports/rag-answer-eval.json';
const DEFAULT_HISTORY = 'docs/baselines/rag-answer-history.jsonl';
const DEFAULT_GOLD = 'tests/fixtures/rag2/gold_set_v3.json';

function parseArgs(argv) {
  const value = (flag, fallback) => {
    const index = argv.indexOf(flag);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  return {
    report: value('--report', DEFAULT_REPORT),
    history: value('--history', DEFAULT_HISTORY),
    gold: value('--gold', ''),
  };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function lastHistoryEntry(path) {
  if (!existsSync(path)) return null;
  const lines = readFileSync(path, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  try {
    return JSON.parse(lines.at(-1));
  } catch {
    return null;
  }
}

/** 报告与历史最后一行可能来自不同批次时，在 reports/rag-gold 里按 generatedAt 找到对应报告。 */
function resolveReport(root, requested, last) {
  const requestedPath = join(root, requested);
  if (!existsSync(requestedPath)) return { path: requestedPath, report: null };
  const report = readJson(requestedPath);
  if (!last?.at || !report?.generatedAt || report.generatedAt === last.at) {
    return { path: requestedPath, report };
  }
  const dir = join(root, 'reports/rag-gold');
  if (existsSync(dir)) {
    for (const name of readdirSync(dir).filter((file) => file.endsWith('-report.json'))) {
      const candidate = join(dir, name);
      const parsed = readJson(candidate);
      if (parsed?.generatedAt === last.at) return { path: candidate, report: parsed };
    }
  }
  return { path: requestedPath, report };
}

/** 兼容 answers 为 { run1: { id: resp } } 与 { id: resp } 两种结构。 */
function firstAnswerRun(answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return {};
  const keys = Object.keys(answers);
  if (keys.length > 0 && keys.every((key) => /^(run)?\d+$/.test(key))) {
    return answers[keys[0]] ?? {};
  }
  return answers;
}

function chunkIndex(entry) {
  for (const field of ['chunk_index', 'chunkIndex', 'index']) {
    if (typeof entry?.[field] === 'number') return entry[field];
  }
  const id = typeof entry?.chunk_id === 'string' ? entry.chunk_id : '';
  const match = /(?:#|:)(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
}

function citedOf(detail, response) {
  const citations = Array.isArray(response?.citations) ? response.citations : [];
  if (citations.length > 0) return citations;
  const docs = Array.isArray(detail?.citedDocs) ? detail.citedDocs : [];
  return docs.map((doc) => ({ doc }));
}

/** 检索 top5：报告若记录 retrieved/hits/sources 就提取文档名，否则返回 null 表示未记录。 */
function retrievedOf(response) {
  const list = response?.retrieved ?? response?.hits ?? response?.sources;
  if (!Array.isArray(list)) return null;
  return list
    .map((item) => (typeof item === 'string' ? item : (item?.doc ?? item?.docId ?? item?.title)))
    .filter(Boolean)
    .slice(0, 5);
}

export function classifyCitationMiss({ expectedDocs, expectedChunk, cited, retrieved }) {
  const citedDocs = cited.map((item) => item?.doc).filter(Boolean);
  const sameDoc = cited.filter((item) => expectedDocs.includes(item?.doc));
  const drift = sameDoc.some((item) => {
    const index = chunkIndex(item);
    return expectedChunk !== null && index !== null && Math.abs(index - expectedChunk) === 1;
  });
  if (drift) return '编号漂移';
  const expectedHit = expectedDocs.some((doc) => citedDocs.includes(doc));
  const extra = citedDocs.some((doc) => !expectedDocs.includes(doc));
  if (expectedHit && extra) return '多引';
  if (retrieved !== null) {
    const retrievedHit = expectedDocs.some((doc) => retrieved.includes(doc));
    return retrievedHit ? '多引' : '未召回';
  }
  return expectedHit ? '多引' : '未召回';
}

function isCitationMiss(detail) {
  return detail?.citationExpected === true && detail?.citationHit === false;
}

function expectedDocsOf(goldItem) {
  const docs = Array.isArray(goldItem?.doc) ? goldItem.doc : [];
  return docs.filter((doc) => doc !== '跨文档');
}

function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  const historyPath = join(root, args.history);
  const last = lastHistoryEntry(historyPath);
  const { path: reportPath, report } = resolveReport(root, args.report, last);
  if (!report) {
    process.stderr.write(`diagnose-citations: 找不到报告 ${reportPath}\n`);
    process.exit(1);
  }
  if (last && report.generatedAt !== last.at) {
    process.stderr.write(
      `diagnose-citations: 报告 generatedAt=${report.generatedAt} 与历史最后一行 at=${last.at} 不一致，结果仅供参考\n`,
    );
  }
  const goldRelative = args.gold || report.gold || DEFAULT_GOLD;
  const goldPath = join(root, goldRelative);
  const gold = existsSync(goldPath) ? readJson(goldPath) : { items: [] };
  const goldById = new Map((gold.items ?? []).map((item) => [item.id, item]));
  const answers = firstAnswerRun(report.answers);
  const details = Array.isArray(report.details) ? report.details : [];

  const misses = details.filter(isCitationMiss);
  const scope = details.filter((detail) => detail?.citationExpected === true).length;
  const counts = { 编号漂移: 0, 多引: 0, 未召回: 0 };
  process.stdout.write(
    `报告：${reportPath}（generatedAt=${report.generatedAt ?? '未知'}）\n` +
      `金样：${goldRelative}；历史末行：${last?.at ?? '无'}；引用范围 ${scope}，未命中 ${misses.length}\n\n`,
  );
  for (const detail of misses) {
    const goldItem = goldById.get(detail.id) ?? {};
    const response = answers[detail.id] ?? {};
    const expectedDocs = expectedDocsOf(goldItem);
    const cited = citedOf(detail, response);
    const retrieved = retrievedOf(response);
    const expectedChunk =
      typeof goldItem.chunk_index === 'number' ? goldItem.chunk_index : chunkIndex(goldItem);
    const category = classifyCitationMiss({
      expectedDocs,
      expectedChunk,
      cited,
      retrieved,
    });
    counts[category] += 1;
    process.stdout.write(
      [
        detail.id,
        String(goldItem.q ?? '').replace(/\s+/g, ' '),
        expectedDocs.join(', ') || '-',
        cited
          .map((item) => (item?.chunk_id ? `${item.doc}#${item.chunk_id}` : item?.doc))
          .join(', ') || '-',
        retrieved === null ? '（报告未记录）' : retrieved.join(', ') || '-',
        category,
      ].join(' | ') + '\n',
    );
  }
  const total = misses.length;
  const dominant = Object.entries(counts).sort((left, right) => right[1] - left[1])[0];
  process.stdout.write(
    `\n统计：编号漂移 ${counts['编号漂移']} · 多引 ${counts['多引']} · 未召回 ${counts['未召回']}（合计 ${total}）\n`,
  );
  if (total > 0) process.stdout.write(`多数类：${dominant[0]}（${dominant[1]}/${total}）\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
