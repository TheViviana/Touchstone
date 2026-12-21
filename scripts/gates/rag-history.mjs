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
 * 否则仅当五字段齐全且未过期的豁免存在时放行（并高亮）。旧行无 status 视为 passed。
 */
export function releaseVerdict(history = [], { final = false, now = new Date() } = {}) {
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
    const state = waiverStatus(latest ?? {}, now);
    const head = `最近一次 RAG 回归未达标（status=${latestStatus}, retCov=${latest?.retCov ?? 'n/a'}）`;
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

  return { problems, waived, latest, passed };
}
