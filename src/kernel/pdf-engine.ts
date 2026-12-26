/**
 * PDF 外部引擎（MinerU）版本口径（ADR 0012 修订）：解析、区间判定与手动升级提示。
 * 纯函数、零 IO；设置页、适配器与诊断共用同一份常量，避免多处漂移。
 */
export const MINERU_VERSION_MIN_MAJOR = 1;
/** 实测 4.4.6 的 `parse --format zip` 产物与解析口径一致；5.x 需另行评审再放开。 */
export const MINERU_VERSION_MAX_MAJOR = 4;
export const MINERU_VERSION_RANGE_LABEL = `${MINERU_VERSION_MIN_MAJOR}.x–${MINERU_VERSION_MAX_MAJOR}.x`;

export type MineruVersionState = 'supported' | 'too-old' | 'too-new' | 'unknown';

/** 从 `--version` 输出提取三段式版本号（缺失修订位补 0）；识别不出返回 null。 */
export function parseMineruVersion(text: string): string | null {
  const match = /(?:^|[^\d.])(\d+)\.(\d+)(?:\.(\d+))?(?![\d.])/.exec(text);
  if (!match) return null;
  return `${match[1]}.${match[2]}.${match[3] ?? '0'}`;
}

export function parseSemver(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (!parts.every((part) => Number.isInteger(part) && part >= 0)) return null;
  return parts as [number, number, number];
}

/** 语义化版本比较：返回 -1 / 0 / 1；无法解析视为最小。 */
export function compareSemver(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  for (let index = 0; index < 3; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function mineruVersionState(version: string): MineruVersionState {
  const parts = parseSemver(version);
  if (!parts) return 'unknown';
  const [major] = parts;
  if (major < MINERU_VERSION_MIN_MAJOR) return 'too-old';
  if (major > MINERU_VERSION_MAX_MAJOR) return 'too-new';
  return 'supported';
}

export function mineruVersionSupported(version: string): boolean {
  return mineruVersionState(version) === 'supported';
}

/** 不可用版本的可操作中文提示；受支持版本返回空串。 */
export function mineruVersionHint(version: string): string {
  const state = mineruVersionState(version);
  if (state === 'supported') return '';
  if (state === 'unknown') {
    return `无法识别 MinerU 版本号，请手动升级 mineru-kit 到受支持区间 ${MINERU_VERSION_RANGE_LABEL}`;
  }
  return `MinerU ${version} 超出支持区间 ${MINERU_VERSION_RANGE_LABEL}，请手动升级或安装受支持的主版本`;
}
