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
