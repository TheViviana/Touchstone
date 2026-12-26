#!/usr/bin/env node
/**
 * 触发矩阵脚本化：按 `docs/08-RAG-REGRESSION.md §七` 的规则，把改动文件映射成必须重跑的命令。
 *
 * 用法：
 *   node scripts/trigger-matrix.mjs                 # 对比 HEAD（含未提交与未跟踪文件）
 *   node scripts/trigger-matrix.mjs --base origin/main
 *   node scripts/trigger-matrix.mjs --files a,b     # 显式指定文件列表
 *   node scripts/trigger-matrix.mjs --base <sha> --dispatch  # 输出 GitHub Actions job 分派变量
 *   node scripts/trigger-matrix.mjs --full --dispatch        # 非 PR 事件强制全量
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const RULES = [
  {
    name: '内核与服务',
    patterns: [/^src\/kernel\//, /^src\/services\//],
    commands: ['pnpm test:unit', 'pnpm test:coverage', 'pnpm gate:coverage-delta'],
  },
  {
    name: '界面与样式',
    patterns: [/^src\/ui\//, /^src\/theme\//, /\.(css|scss|less)$/],
    commands: ['pnpm test:unit', 'pnpm test:e2e'],
  },
  {
    name: 'Tauri 适配器与文件监听',
    patterns: [/^src\/adapters\/tauri\//],
    commands: ['pnpm test:unit', 'pnpm test:e2e', 'pnpm gate:rust-coverage'],
  },
  {
    name: 'RAG 适配器与假服务',
    patterns: [/^src\/adapters\/rag\//, /^scripts\/fake-services\//],
    commands: ['pnpm test:unit', 'pnpm test:contract', 'pnpm test:rag-regression'],
  },
  {
    name: 'LLM 适配器',
    patterns: [/^src\/adapters\/llm\//],
    commands: ['pnpm test:unit', 'pnpm test:contract'],
  },
  {
    name: '组合根与入口',
    patterns: [/^src\/main\.tsx$/, /^src\/compose\.ts$/],
    commands: ['pnpm test:unit', 'pnpm test:e2e'],
  },
  {
    name: '测试与装配',
    patterns: [/^tests\/(wiring|property|config)\//, /^src\/test\//],
    commands: ['pnpm test:unit'],
  },
  {
    name: 'Rust 侧',
    patterns: [/^src-tauri\//],
    commands: ['pnpm check:rust', 'pnpm gate:rust-coverage'],
  },
  {
    name: '导入夹具',
    patterns: [/^fixtures\/import\//, /^tests\/import\//],
    commands: ['pnpm test:import'],
  },
  {
    name: '发布与撤回',
    patterns: [
      /^src\/services\/publish-/,
      /^src\/services\/workspace-store/,
      /^src\/adapters\/publishers\//,
      /^e2e\/publish\.spec\.ts$/,
    ],
    commands: ['pnpm test:unit', 'pnpm exec playwright test e2e/publish.spec.ts'],
  },
  {
    name: '翻译',
    patterns: [
      /^src\/kernel\/translate\.ts$/,
      /^src\/services\/translate-service\.ts$/,
      /^src\/adapters\/translate\//,
    ],
    commands: ['pnpm test:unit', 'pnpm test:e2e'],
  },
  {
    name: '阅读与右栏',
    patterns: [
      /^src\/ui\/reading\//,
      /^src\/ui\/rail\//,
      /^src\/kernel\/article-insights\.ts$/,
      /^src\/kernel\/outline\.ts$/,
    ],
    commands: ['pnpm test:unit', 'pnpm test:e2e'],
  },
  {
    name: 'CSP 与权限',
    patterns: [/^src-tauri\/tauri\.conf\.json$/],
    commands: ['pnpm test:unit', 'pnpm check:rust'],
  },
  {
    name: '文档与规格',
    patterns: [/^README\.md$/, /^AGENTS\.md$/, /^Plan\.md$/, /^Prompt\.md$/, /^docs\//],
    commands: ['pnpm check'],
  },
  {
    name: '门禁脚本',
    patterns: [/^scripts\/gates\//, /^scripts\/check\.mjs$/],
    commands: ['pnpm test:gates', 'pnpm check'],
  },
  {
    name: '桌面端 E2E',
    patterns: [/^scripts\/e2e-desktop\//, /^\.github\/workflows\/e2e-desktop\.yml$/],
    commands: ['pnpm test:e2e:desktop'],
  },
];

/** 触发矩阵命令 → CI job 的映射：与 `.github/workflows/ci.yml` 的 job 名保持一致。 */
export const CI_JOBS = ['quality', 'rust', 'e2e'];

/** 独立手动 workflow（ADR 0064 方案 A）的 job，不参与 ci.yml 的必需检查分派。 */
export const DESKTOP_E2E_JOB = 'e2e-desktop';
const ALL_JOBS = [...CI_JOBS, DESKTOP_E2E_JOB];

const COMMAND_JOBS = {
  'pnpm test:unit': ['quality'],
  'pnpm test:coverage': ['quality'],
  'pnpm gate:coverage-delta': ['quality'],
  'pnpm test:gates': ['quality'],
  'pnpm test:contract': ['quality'],
  'pnpm test:rag-regression': ['quality'],
  'pnpm test:import': ['quality'],
  'pnpm check': ['quality', 'rust'],
  'pnpm check:rust': ['rust'],
  'pnpm gate:rust-coverage': ['rust'],
  'pnpm test:e2e': ['e2e'],
  'pnpm exec playwright test e2e/publish.spec.ts': ['e2e'],
  'pnpm test:e2e:desktop': [DESKTOP_E2E_JOB],
};

/** 按改动文件返回去重后的命令列表（保持规则与命令出现的顺序）。 */
export function commandsFor(files) {
  const commands = new Set();
  const matched = [];
  for (const file of files) {
    for (const rule of RULES) {
      if (rule.patterns.some((pattern) => pattern.test(file))) {
        if (!matched.includes(rule.name)) matched.push(rule.name);
        for (const command of rule.commands) commands.add(command);
      }
    }
  }
  return { rules: matched, commands: [...commands] };
}

/**
 * 把触发矩阵映射为 CI job 分派：命中的命令各自映射到负责执行的 job；
 * 改动未命中任何规则时回退全量（避免新目录/根配置出现盲区）。
 */
export function requiredJobs(files) {
  const result = commandsFor(files);
  if (files.length === 0) {
    return { ...result, jobs: [], fallback: 'no-changes', unmapped: [] };
  }
  if (result.rules.length === 0) {
    return { ...result, jobs: [...CI_JOBS], fallback: 'unmatched', unmapped: [] };
  }
  const jobs = new Set();
  const unmapped = [];
  for (const command of result.commands) {
    const mapped = COMMAND_JOBS[command];
    if (!mapped) {
      unmapped.push(command);
      continue;
    }
    for (const job of mapped) jobs.add(job);
  }
  if (unmapped.length > 0) {
    return { ...result, jobs: [...CI_JOBS], fallback: 'unmapped-command', unmapped };
  }
  return {
    ...result,
    jobs: ALL_JOBS.filter((job) => jobs.has(job)),
    fallback: null,
    unmapped: [],
  };
}

/** GitHub Actions `$GITHUB_OUTPUT` 格式：每个 job 一行 `<job>=true|false`。 */
export function formatDispatch(jobs) {
  return `${CI_JOBS.map((job) => `${job}=${jobs.includes(job)}`).join('\n')}\n`;
}

/** 独立 workflow_dispatch 的桌面 E2E 分派判定（不改变 ci.yml 的 quality/rust/e2e 输出）。 */
export function desktopE2eRequired(files) {
  return requiredJobs(files).jobs.includes(DESKTOP_E2E_JOB);
}

export function formatDesktopDispatch(jobs) {
  return `${DESKTOP_E2E_JOB}=${jobs.includes(DESKTOP_E2E_JOB)}\n`;
}

export function formatReport(files, result) {
  if (files.length === 0) return 'trigger-matrix: 没有改动文件，无需重跑\n';
  const lines = [`改动文件（${files.length}）：`, ...files.map((file) => `  - ${file}`)];
  lines.push(
    `命中规则：${result.rules.length > 0 ? result.rules.join('、') : '无（改动未命中任何规则，仍建议跑 pnpm check）'}`,
  );
  lines.push('必须重跑：', ...result.commands.map((command) => `  - ${command}`));
  return `${lines.join('\n')}\n`;
}

function changedFiles(base) {
  const tracked = execFileSync('git', ['diff', '--name-only', base], { encoding: 'utf8' });
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  });
  return [...new Set(`${tracked}\n${untracked}`.split('\n').filter((line) => line.trim() !== ''))];
}

function main() {
  const args = process.argv.slice(2);
  const baseIndex = args.indexOf('--base');
  const filesIndex = args.indexOf('--files');
  const dispatch = args.includes('--dispatch');
  const full = args.includes('--full');
  const files =
    filesIndex >= 0
      ? (args[filesIndex + 1] ?? '').split(',').filter(Boolean)
      : full
        ? []
        : changedFiles(baseIndex >= 0 ? (args[baseIndex + 1] ?? 'HEAD') : 'HEAD');

  if (dispatch) {
    if (full) {
      process.stdout.write(formatDispatch(CI_JOBS));
      return;
    }
    const result = requiredJobs(files);
    if (result.fallback) {
      process.stderr.write(
        `trigger-matrix: ${result.fallback}，CI 强制全量（${result.unmapped.join(', ') || '无命中规则'}）\n`,
      );
    }
    process.stdout.write(formatDispatch(result.jobs));
    return;
  }

  process.stdout.write(formatReport(files, commandsFor(files)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
