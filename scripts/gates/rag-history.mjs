import { commitsMatch } from './commit-binding.mjs';

/**
 * RAG 回归历史：每次 live 都追加一行，用 `status` 区分达标与失败。
 * `release-check` 只取"最近一次通过"，避免一次失败运行长期占住"最近一次"。
 * 历史文件只允许追加，不允许改写或删除旧行（旧行没有 status 时按 retCov ≥ threshold 判定）。
 */
export function historyEntry({
  at,
  retCov,
  items,
  scoreable,
  threshold,
  misses,
  status,
  engine,
  commit,
}) {
  return {
    at,
    retCov,
    items,
    scoreable,
    threshold,
    misses,
    ...(engine ? { engine } : {}),
    ...(commit ? { commit } : {}),
    status: status ?? (Number(retCov) >= Number(threshold) ? 'passed' : 'failed'),
  };
}

/** 答案级评测历史行：准确率与引用命中率都达标才算 passed，阈值一并落盘便于回放。 */
export function answerHistoryEntry({
  at,
  items,
  correct,
  accuracy,
  citationHitRate,
  accuracyThreshold = 0.8,
  citationThreshold = 0.85,
  misses,
  status,
  commit,
  locale,
}) {
  const passed =
    Number(accuracy) >= Number(accuracyThreshold) &&
    Number(citationHitRate) >= Number(citationThreshold);
  return {
    at,
    items,
    correct,
    accuracy,
    citationHitRate,
    accuracyThreshold,
    citationThreshold,
    misses,
    ...(locale ? { locale } : {}),
    ...(commit ? { commit } : {}),
    status: status ?? (passed ? 'passed' : 'failed'),
  };
}

/**
 * 证据与当前代码绑定：最近一次通过的 live 记录必须带 commit 且等于 HEAD，
 * 否则旧证据不能为新代码背书。返回提示文案；无需绑定时返回 null。
 */
function commitBindingMessage(passed, expectedCommit, label) {
  if (!expectedCommit || !passed) return null;
  if (!passed.commit) {
    return `最近一次通过的 ${label}没有 commit 字段，无法验证是否对应当前代码（代码提交=${expectedCommit}），请重跑 live 评测`;
  }
  if (!commitsMatch(passed.commit, expectedCommit)) {
    return `最近一次通过的 ${label} commit=${passed.commit} 与当前代码提交 ${expectedCommit} 不一致，旧证据不能为新代码背书，请重跑 live 评测`;
  }
  return null;
}

function historyEntryPassed(entry = {}) {
  if (entry.status !== undefined) return entry.status === 'passed';
  return Number(entry.retCov) >= Number(entry.threshold ?? 0.95);
}

/** 当前 gold 集的题量与可计分题数（只有 fact + multi 进入检索覆盖计分）。 */
export function goldCounts(gold = {}) {
  const items = Array.isArray(gold?.items) ? gold.items : [];
  const scoreable = items.filter((item) => item.type === 'fact' || item.type === 'multi').length;
  return { items: items.length, scoreable };
}

/**
 * 历史证据与新金样题量一致性：最近一次 passed 条目的 items/scoreable 必须与当前 gold 一致，
 * 否则旧口径（如 v2 31 题）不能为 v3 60 题背书。返回的问题带 RAG_HISTORY_STALE 便于日志检索。
 */
export function goldHistoryConsistency(history = [], counts = {}) {
  const passed = latestPassed(history);
  const expectedItems = Number(counts?.items ?? 0);
  if (!passed || !(expectedItems > 0)) return { stale: false, problems: [] };
  const problems = [];
  if (Number(passed.items) !== expectedItems) {
    problems.push(
      `RAG_HISTORY_STALE 最近一次通过的 RAG 回归 items=${passed.items ?? 'n/a'} 与当前 gold ${expectedItems} 不一致`,
    );
  }
  if (Number(passed.scoreable) !== Number(counts?.scoreable)) {
    problems.push(
      `RAG_HISTORY_STALE 最近一次通过的 RAG 回归 scoreable=${passed.scoreable ?? 'n/a'} 与当前 gold ${counts?.scoreable ?? 'n/a'} 不一致`,
    );
  }
  return { stale: problems.length > 0, problems };
}

export function latestPassed(history = []) {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index] ?? {};
    if (historyEntryPassed(entry)) return entry;
  }
  return null;
}

/** 豁免必须五字段齐全（含审批人与到期时间）：只写一句 waived 不算。 */
export function waiverComplete(entry = {}) {
  const reason = String(entry.waivedReason ?? '').trim();
  const at = String(entry.waivedAt ?? '').trim();
  const until = String(entry.waivedUntil ?? '').trim();
  const by = String(entry.waivedBy ?? '').trim();
  return (
    entry.waived === true && reason.length > 0 && at.length > 0 && until.length > 0 && by.length > 0
  );
}

/**
 * 豁免状态：none（没申请）/ incomplete（字段不全）/ invalid-date（到期时间不可解析）
 * / expired（已过期）/ active（有效）。过期即阻断，避免一次豁免变成永久绿灯。
 */
export function waiverStatus(entry = {}, now = new Date()) {
  if (entry.waived !== true) return 'none';
  if (!waiverComplete(entry)) return 'incomplete';
  const until = Date.parse(String(entry.waivedUntil));
  if (Number.isNaN(until)) return 'invalid-date';
  return until > now.getTime() ? 'active' : 'expired';
}

/**
 * 发布判定：① 最近一次"通过"必须达标；② 最新一条状态必须是 passed，
 * 否则仅当五字段齐全且未过期的豁免存在时放行（并高亮）。旧行无 status 时按 retCov 判定。
 * ③ 给定 `expectedEngine` 时，通过记录必须来自该引擎：默认引擎换掉后旧证据自动失效。
 */
export function releaseVerdict(
  history = [],
  { final = false, now = new Date(), expectedEngine = null, expectedCommit = null } = {},
) {
  const problems = [];
  const warnings = [];
  const waived = [];
  const latest = history.at(-1) ?? null;
  const passed = latestPassed(history);

  if (passed) {
    const threshold = Number(passed.threshold ?? 0.95);
    if (!(Number(passed.retCov) >= threshold)) {
      problems.push(`最近一次通过的 RAG 回归 retCov ${passed.retCov} < ${threshold}`);
    }
    if (expectedEngine) {
      // 旧记录没有 engine 字段，按 external 处理：它们不能为内置引擎背书。
      const engine = String(passed.engine ?? 'external');
      if (engine !== expectedEngine) {
        const message = `RAG live 证据来自 ${engine} 引擎，与默认引擎 ${expectedEngine} 不一致，需用 ${expectedEngine} 重新跑 live 回归`;
        if (final) problems.push(message);
        else warnings.push(message);
      }
    }
    const commitMessage = commitBindingMessage(passed, expectedCommit, 'RAG 回归');
    if (commitMessage) {
      if (final) problems.push(commitMessage);
      else warnings.push(commitMessage);
    }
  } else if (final) {
    problems.push(
      '缺少通过的 RAG live 记录（docs/baselines/rag-regression-history.jsonl），请先跑 pnpm test:rag-regression --live',
    );
  }

  const latestStatus = latest === null || historyEntryPassed(latest) ? 'passed' : 'failed';
  if (latestStatus !== 'passed') {
    const state = waiverStatus(latest ?? {}, now);
    const head = `最近一次 RAG 回归未达标（status=${latestStatus}, retCov=${latest?.retCov ?? 'n/a'}）`;
    if (state === 'active') {
      waived.push({ ...latest, status: latestStatus });
    } else if (state === 'expired') {
      problems.push(
        `${head}，豁免已于 ${latest?.waivedUntil} 过期（waivedReason=${latest?.waivedReason}）`,
      );
    } else if (state === 'invalid-date') {
      problems.push(`${head}，豁免的 waivedUntil 无法解析：${latest?.waivedUntil}`);
    } else {
      problems.push(
        `${head}，且没有五字段齐全的豁免（waived/waivedReason/waivedAt/waivedUntil/waivedBy）`,
      );
    }
  }

  return { problems, warnings, waived, latest, passed };
}

function answerEntryPassed(entry) {
  const accuracyThreshold = Number(entry?.accuracyThreshold ?? 0.8);
  const citationThreshold = Number(entry?.citationThreshold ?? 0.85);
  const meets =
    Number(entry?.accuracy) >= accuracyThreshold &&
    Number(entry?.citationHitRate) >= citationThreshold;
  if (entry?.status === undefined) return meets;
  return entry.status === 'passed';
}

/**
 * 答案级评测发布判定：与检索历史对称——最近一次 passed 必须达标，最新一条不是 passed
 * 时必须有五字段齐全且未过期的豁免。旧行没有 status/阈值时按默认阈值 0.8/0.85 回放。
 */
export function answerReleaseVerdict(
  history = [],
  { final = false, now = new Date(), expectedCommit = null, counts = null } = {},
) {
  const problems = [];
  const warnings = [];
  const waived = [];
  const latest = history.at(-1) ?? null;
  let passed = null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (answerEntryPassed(history[index])) {
      passed = history[index];
      break;
    }
  }

  if (passed) {
    const accuracyThreshold = Number(passed.accuracyThreshold ?? 0.8);
    const citationThreshold = Number(passed.citationThreshold ?? 0.85);
    if (
      !(Number(passed.accuracy) >= accuracyThreshold) ||
      !(Number(passed.citationHitRate) >= citationThreshold)
    ) {
      problems.push(
        `最近一次通过的答案级评测未达标 accuracy=${passed.accuracy} citationHitRate=${passed.citationHitRate}（阈值 ${accuracyThreshold}/${citationThreshold}）`,
      );
    }
    const commitMessage = commitBindingMessage(passed, expectedCommit, '答案级评测');
    if (commitMessage) {
      if (final) problems.push(commitMessage);
      else warnings.push(commitMessage);
    }
    if (counts && Number(counts.items) > 0 && Number(passed.items) !== Number(counts.items)) {
      const message = `RAG_HISTORY_STALE 最近一次通过的答案级评测 items=${passed.items ?? 'n/a'} 与当前 gold ${counts.items} 不一致`;
      if (final) problems.push(message);
      else warnings.push(message);
    }
  } else if (final) {
    problems.push(
      '缺少通过的答案级 live 记录（docs/baselines/rag-answer-history.jsonl），请先跑 pnpm test:answer-eval --live',
    );
  }

  const latestPassed = latest === null ? true : answerEntryPassed(latest);
  if (!latestPassed) {
    const state = waiverStatus(latest ?? {}, now);
    const head = `最近一次答案级评测未达标（status=${latest?.status ?? 'failed'}, accuracy=${latest?.accuracy ?? 'n/a'}, citationHitRate=${latest?.citationHitRate ?? 'n/a'}）`;
    if (state === 'active') {
      waived.push(latest);
    } else if (state === 'expired') {
      problems.push(
        `${head}，豁免已于 ${latest?.waivedUntil} 过期（waivedReason=${latest?.waivedReason}）`,
      );
    } else if (state === 'invalid-date') {
      problems.push(`${head}，豁免的 waivedUntil 无法解析：${latest?.waivedUntil}`);
    } else {
      problems.push(
        `${head}，且没有五字段齐全的豁免（waived/waivedReason/waivedAt/waivedUntil/waivedBy）`,
      );
    }
  }

  return { problems, warnings, waived, latest, passed };
}
