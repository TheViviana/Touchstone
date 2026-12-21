/**
 * RAG 回归历史：每次 live 都追加一行，用 `status` 区分达标与失败。
 * `release-check` 只取"最近一次通过"，避免一次失败运行长期占住"最近一次"。
 * 历史文件只允许追加，不允许改写或删除旧行（旧行没有 status 时按 retCov ≥ threshold 判定）。
 */
export function historyEntry({ at, retCov, items, scoreable, threshold, misses, status }) {
  return {
    at,
    retCov,
    items,
    scoreable,
    threshold,
    misses,
    status: status ?? (Number(retCov) >= Number(threshold) ? 'passed' : 'failed'),
  };
}

export function latestPassed(history = []) {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index] ?? {};
    const threshold = Number(entry.threshold ?? 0.95);
    const passed =
      entry.status === 'passed' ||
      (entry.status === undefined && Number(entry.retCov) >= threshold);
    if (passed) return entry;
  }
  return null;
}

/** 豁免必须三字段齐全：只写一句 waived 不算。 */
export function waiverComplete(entry = {}) {
  const reason = String(entry.waivedReason ?? '').trim();
  const at = String(entry.waivedAt ?? '').trim();
  return entry.waived === true && reason.length > 0 && at.length > 0;
}

/**
 * 发布判定：① 最近一次"通过"必须达标；② 最新一条状态必须是 passed，
 * 否则仅当三字段齐全的豁免存在时放行（并高亮）。旧行无 status 视为 passed。
 */
export function releaseVerdict(history = [], { final = false } = {}) {
  const problems = [];
  const waived = [];
  const latest = history.at(-1) ?? null;
  const passed = latestPassed(history);

  if (passed) {
    const threshold = Number(passed.threshold ?? 0.95);
    if (!(Number(passed.retCov) >= threshold)) {
      problems.push(`最近一次通过的 RAG 回归 retCov ${passed.retCov} < ${threshold}`);
    }
  } else if (final) {
    problems.push(
      '缺少通过的 RAG live 记录（docs/baselines/rag-regression-history.jsonl），请先跑 pnpm test:rag-regression --live',
    );
  }

  const latestStatus = latest?.status ?? 'passed';
  if (latestStatus !== 'passed') {
    if (waiverComplete(latest)) {
      waived.push(latest);
    } else {
      problems.push(
        `最近一次 RAG 回归未达标（status=${latestStatus}, retCov=${latest?.retCov ?? 'n/a'}），且没有三字段齐全的豁免（waived/waivedReason/waivedAt）`,
      );
    }
  }

  return { problems, waived, latest, passed };
}
