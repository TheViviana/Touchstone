/**
 * MinerU 探测：只在用户自装的本地引擎里找，不下载、不内置。
 * 探测顺序为"显式配置 → `TOUCHSTONE_MINERU_BIN` → PATH 上的 `mineru-kit`/`mineru`"，
 * 每个候选都跑固定 argv 的 `--version`，版本超出窗口即视为不可用（ADR 0012）。
 */

export interface MineruRunInput {
  bin: string;
  args: readonly string[];
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

export interface MineruRunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** 执行外部进程的唯一入口：实现方必须固定 argv、不经 shell、超时杀掉子进程。 */
export type MineruRunner = (input: MineruRunInput) => Promise<MineruRunResult>;

export interface MineruProbeDeps {
  /** 设置页里记录的绝对路径，优先级最高。 */
  configuredBin?: string;
  env?: Record<string, string | undefined>;
  exists?: (path: string) => Promise<boolean>;
  run?: MineruRunner;
}

export interface MineruProbeResult {
  available: boolean;
  bin?: string;
  version?: string;
  reason?: string;
}

export const MINERU_BIN_ENV = 'TOUCHSTONE_MINERU_BIN';
/** 只认 `mineru-kit`：`mineru parse` 依赖本地常驻服务，不满足"可选、可回退"的接入方式。 */
export const MINERU_CANDIDATE_NAMES = ['mineru-kit'] as const;
export const MINERU_VERSION_MIN_MAJOR = 1;
/** 实测 4.4.6 的 `parse --format zip` 产物与我们的解析口径一致。 */
export const MINERU_VERSION_MAX_MAJOR = 4;
export const MINERU_PROBE_TIMEOUT_MS = 10_000;
export const MINERU_VERSION_ARGS = ['--version'] as const;

export function parseMineruVersion(text: string): string | null {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (!match) return null;
  return `${match[1]}.${match[2]}.${match[3] ?? '0'}`;
}

export function mineruVersionSupported(version: string): boolean {
  const major = Number(version.split('.')[0]);
  return (
    Number.isInteger(major) &&
    major >= MINERU_VERSION_MIN_MAJOR &&
    major <= MINERU_VERSION_MAX_MAJOR
  );
}

function pathCandidates(env: Record<string, string | undefined>): string[] {
  const dirs = (env.PATH ?? '').split(':').filter((dir) => dir.trim() !== '');
  return dirs.flatMap((dir) =>
    MINERU_CANDIDATE_NAMES.map((name) => `${dir.replace(/\/+$/, '')}/${name}`),
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function inspect(bin: string, run: MineruRunner): Promise<MineruProbeResult> {
  let output: MineruRunResult;
  try {
    output = await run({
      bin,
      args: [...MINERU_VERSION_ARGS],
      timeoutMs: MINERU_PROBE_TIMEOUT_MS,
    });
  } catch (error) {
    return { available: false, bin, reason: `探测 MinerU 版本失败：${messageOf(error)}` };
  }
  if (output.code !== 0) {
    return { available: false, bin, reason: `探测 MinerU 版本失败（退出码 ${output.code}）` };
  }
  const version = parseMineruVersion(`${output.stdout}\n${output.stderr}`);
  if (!version) {
    return { available: false, bin, reason: '无法从 MinerU 输出识别版本号' };
  }
  if (!mineruVersionSupported(version)) {
    return {
      available: false,
      bin,
      version,
      reason: `MinerU ${version} 超出支持区间 ${MINERU_VERSION_MIN_MAJOR}–${MINERU_VERSION_MAX_MAJOR}，请安装受支持的主版本`,
    };
  }
  return { available: true, bin, version };
}

export async function probeMineru(deps: MineruProbeDeps = {}): Promise<MineruProbeResult> {
  const env = deps.env ?? {};
  const exists = deps.exists ?? (async () => false);
  const { run } = deps;
  if (!run) {
    return {
      available: false,
      reason: '未接入外部进程执行器：MinerU 需要本地进程桥，暂不可用',
    };
  }

  const explicit = [deps.configuredBin, env[MINERU_BIN_ENV]].filter(
    (bin): bin is string => typeof bin === 'string' && bin.trim() !== '',
  );
  let failure: MineruProbeResult | null = null;
  for (const bin of [...new Set([...explicit, ...pathCandidates(env)])]) {
    if (!(await exists(bin))) continue;
    const result = await inspect(bin, run);
    if (result.available) return result;
    // 已安装但不可用（版本超窗/版本读不出）也继续找下一个候选，最后再报第一条原因。
    failure ??= result;
  }
  if (failure) return failure;
  return {
    available: false,
    reason: `未找到 ${MINERU_CANDIDATE_NAMES.join(' / ')}：可用 ${MINERU_BIN_ENV} 指定绝对路径`,
  };
}
