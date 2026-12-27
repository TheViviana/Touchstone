/**
 * Linux CI 桌面端 E2E 证据获取（T3 · D1，ADR 0075）：
 * 用 gh CLI 查 ci.yml 在 main 上最近一次 success 的 run，要求 headSha 与当前 HEAD 一致，
 * 再下载 e2e-desktop-artifacts 里的 summary.json 并按 6 会话 / 20 断言校验。
 * 任何失败都必须如实落到 reasonCode，不得伪造 passed；runner 可注入，测试不访问真实 GitHub。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateE2eDesktopSummary } from './package-core.mjs';

export const DEFAULT_REPO = 'TheViviana/Touchstone';
export const CI_WORKFLOW = 'ci.yml';
export const DESKTOP_ARTIFACT = 'e2e-desktop-artifacts';

export function createGhRunner(command = 'gh') {
  return (args) => {
    const result = spawnSync(command, args, { encoding: 'utf8', timeout: 30_000 });
    if (result.error) {
      return {
        ok: false,
        status: null,
        stdout: '',
        stderr: '',
        error: result.error.message,
      };
    }
    return {
      ok: result.status === 0,
      status: result.status,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      error: null,
    };
  };
}

function failureText(result) {
  if (!result) return 'gh 无返回';
  if (result.error) return result.error;
  return String(result.stderr ?? '').trim() || `exit ${String(result.status ?? 'null')}`;
}

export function findSuccessfulRun({
  repo = DEFAULT_REPO,
  branch = 'main',
  workflow = CI_WORKFLOW,
  run = createGhRunner(),
} = {}) {
  const result = run([
    'run',
    'list',
    '--repo',
    repo,
    '--workflow',
    workflow,
    '--branch',
    branch,
    '--status',
    'success',
    '--limit',
    '5',
    '--json',
    'databaseId,headSha,conclusion,status,createdAt,updatedAt',
  ]);
  if (!result || !result.ok) {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-gh-unavailable',
      reason: `gh CLI 不可用或查询失败：${failureText(result)}`,
    };
  }
  let runs;
  try {
    runs = JSON.parse(String(result.stdout ?? '').trim() || '[]');
  } catch {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-gh-unavailable',
      reason: 'gh run list 输出不是合法 JSON',
    };
  }
  if (!Array.isArray(runs)) {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-gh-unavailable',
      reason: 'gh run list 输出不是数组',
    };
  }
  const successful = runs.filter(
    (item) =>
      item &&
      typeof item === 'object' &&
      (item.conclusion === 'success' || item.conclusion === undefined) &&
      (item.status === 'completed' || item.status === undefined),
  );
  if (successful.length === 0) {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-no-successful-run',
      reason: `未找到 ${workflow} 在 ${branch} 上最近一次成功的 run`,
    };
  }
  const latest = successful[0];
  if (typeof latest.databaseId !== 'number' && typeof latest.databaseId !== 'string') {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-gh-unavailable',
      reason: 'gh run list 结果缺少 databaseId',
    };
  }
  return {
    status: 'passed',
    runId: latest.databaseId,
    headSha: typeof latest.headSha === 'string' ? latest.headSha : '',
    createdAt: typeof latest.createdAt === 'string' ? latest.createdAt : null,
  };
}

function findSummaryJson(dir) {
  const entries = readdirSync(dir).sort();
  for (const name of entries) {
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) {
      const nested = findSummaryJson(full);
      if (nested) return nested;
    } else if (name === 'summary.json') {
      return full;
    }
  }
  return null;
}

export function downloadDesktopSummary({
  repo = DEFAULT_REPO,
  runId,
  run = createGhRunner(),
  workDir,
} = {}) {
  const dir = workDir || mkdtempSync(join(tmpdir(), 'touchstone-ci-e2e-'));
  const ownsDir = !workDir;
  try {
    const result = run([
      'run',
      'download',
      String(runId),
      '--repo',
      repo,
      '--name',
      DESKTOP_ARTIFACT,
      '--dir',
      dir,
    ]);
    if (!result || !result.ok) {
      return {
        status: 'unavailable',
        reasonCode: 'e2e-desktop-artifact-missing',
        reason: `ci run ${String(runId)} 缺少制品 ${DESKTOP_ARTIFACT}：${failureText(result)}`,
      };
    }
    if (!existsSync(dir)) {
      return {
        status: 'unavailable',
        reasonCode: 'e2e-desktop-artifact-missing',
        reason: `ci run ${String(runId)} 的制品目录为空`,
      };
    }
    const summaryFile = findSummaryJson(dir);
    if (!summaryFile) {
      return {
        status: 'unavailable',
        reasonCode: 'e2e-desktop-artifact-missing',
        reason: `ci run ${String(runId)} 的制品中缺少 summary.json`,
      };
    }
    let summary;
    try {
      summary = JSON.parse(readFileSync(summaryFile, 'utf8'));
    } catch (error) {
      return {
        status: 'failed',
        reasonCode: 'e2e-desktop-failed',
        reason: `桌面端 E2E summary 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
      };
    }
    try {
      const stats = validateE2eDesktopSummary(summary);
      return { status: 'passed', summary, stats };
    } catch (error) {
      return {
        status: 'failed',
        reasonCode: 'e2e-desktop-failed',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  } finally {
    if (ownsDir) rmSync(dir, { recursive: true, force: true });
  }
}

/** 查最近成功 run → 校验 HEAD → 下载并校验 summary；每一步失败都有稳定 reasonCode。 */
export function fetchCiDesktopSummary({
  head,
  repo = DEFAULT_REPO,
  run = createGhRunner(),
  workDir,
} = {}) {
  if (!head) {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-commit-mismatch',
      reason: '当前 HEAD 为空，无法与 CI run 比对',
    };
  }
  const found = findSuccessfulRun({ repo, run });
  if (found.status !== 'passed') return found;
  if (found.headSha !== head) {
    return {
      status: 'unavailable',
      reasonCode: 'e2e-desktop-commit-mismatch',
      reason: `CI run ${String(found.runId)} 的 headSha ${found.headSha || '（缺失）'} ≠ 当前 HEAD ${head}`,
      runId: found.runId,
      runHeadSha: found.headSha,
    };
  }
  const downloaded = downloadDesktopSummary({ repo, runId: found.runId, run, workDir });
  return { ...downloaded, runId: found.runId, runHeadSha: found.headSha };
}

function defaultExists(path) {
  return Boolean(path) && existsSync(path);
}

function defaultReadJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/**
 * 桌面端 E2E 证据决策（纯编排，便于单测）：
 * 手动 --e2e-desktop-summary 优先；干净工作区且未禁用时尝试 CI 自动获取；
 * dirty 或 --no-fetch-ci 时退回本机 reports/e2e-desktop/summary.json，缺失则如实 unavailable。
 */
export function resolveE2eDesktopEvidence({
  manualSummaryPath = null,
  localSummaryPath = null,
  head = '',
  dirty = true,
  noFetchCi = false,
  fetchCi = fetchCiDesktopSummary,
  exists = defaultExists,
  readJson = defaultReadJson,
} = {}) {
  const passed = (raw, stats, source, extra = {}) => ({
    status: 'passed',
    reasonCode: null,
    reason: null,
    file: 'evidence/e2e-desktop-summary.json',
    source,
    raw,
    stats,
    ...extra,
  });
  const failed = (reasonCode, reason, source, extra = {}) => ({
    status: statusOfCode(reasonCode),
    reasonCode,
    reason,
    file: null,
    source,
    raw: null,
    stats: null,
    ...extra,
  });
  if (manualSummaryPath) {
    if (!exists(manualSummaryPath)) {
      throw new Error(`--e2e-desktop-summary 指定的文件不存在：${manualSummaryPath}`);
    }
    try {
      const raw = readJson(manualSummaryPath);
      return passed(raw, validateE2eDesktopSummary(raw), 'manual');
    } catch (error) {
      return failed(
        'e2e-desktop-failed',
        error instanceof Error ? error.message : String(error),
        'manual',
      );
    }
  }
  if (!dirty && !noFetchCi) {
    const fetched = fetchCi({ head });
    if (fetched.status === 'passed') {
      return passed(fetched.summary, fetched.stats, 'ci', {
        runId: fetched.runId ?? null,
        runHeadSha: fetched.runHeadSha ?? null,
      });
    }
    return failed(
      fetched.reasonCode ?? 'e2e-desktop-failed',
      fetched.reason ?? 'CI 桌面端证据不可用',
      'ci',
      {
        runId: fetched.runId ?? null,
        runHeadSha: fetched.runHeadSha ?? null,
      },
    );
  }
  if (localSummaryPath && exists(localSummaryPath)) {
    try {
      const raw = readJson(localSummaryPath);
      return passed(raw, validateE2eDesktopSummary(raw), 'local');
    } catch (error) {
      return failed(
        'e2e-desktop-failed',
        error instanceof Error ? error.message : String(error),
        'local',
      );
    }
  }
  return {
    status: 'unavailable',
    reasonCode: null,
    reason:
      'tauri-driver 仅支持 Linux，本机 macOS 无真实二进制 E2E 证据；干净提交下会自动获取与 HEAD 匹配的 Linux CI artifact，或手动传入 --e2e-desktop-summary',
    file: null,
    source: 'none',
    raw: null,
    stats: null,
  };
}

function statusOfCode(code) {
  if (code === 'e2e-desktop-failed' || code === 'e2e-desktop-commit-mismatch') return 'failed';
  return 'unavailable';
}
