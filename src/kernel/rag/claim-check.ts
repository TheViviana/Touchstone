/**
 * 引用核验与答案自检（ADR 0052 / CL-204）：把答案切成可核验的句子，
 * 关联 `[n]` 标记与核验结论；纯函数、零 IO。
 */
export const CLAIM_VERDICTS = ['supported', 'partial', 'unsupported'] as const;
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number];
export type ClaimLevel = ClaimVerdict | 'uncited' | 'unverified';

export interface Claim {
  index: number;
  text: string;
  /** 句中出现的引用序号（1 起始），原样保留，超出引用总数时由上层判为无效。 */
  markers: number[];
}

export interface JudgedClaim {
  index: number;
  verdict: ClaimVerdict;
  reason?: string;
}

export interface ClaimCheck {
  index: number;
  text: string;
  /** 有效的引用序号（1 起始，按出现顺序去重）。 */
  markers: number[];
  level: ClaimLevel;
  reason?: string;
}

export interface ClaimBadge {
  label: string;
  tone: 'ok' | 'warn' | 'bad' | 'muted';
}

export interface ClaimCounts {
  total: number;
  supported: number;
  partial: number;
  unsupported: number;
  uncited: number;
  unverified: number;
}

const LIST_PREFIX = /^\s*(?:[-*+]|\d+[.)])\s+/;
const MARKER = /\[(\d+)\]/g;

function isMeaningful(text: string): boolean {
  // 去掉 Markdown 标记、标点与空白后仍要有实际文字，避免把分隔线/空列表项当成句子。
  return text.replace(/[`*_#>~|\-:[\]()\s，。；：、！？!?.,]/g, '') !== '';
}

/** 把一段回答切成句子级主张；跳过代码围栏与标题行，保留句中的 `[n]` 标记。 */
export function splitClaims(answer: string): Claim[] {
  const claims: Claim[] = [];
  let inFence = false;
  for (const rawLine of answer.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('```') || line.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || line === '' || /^#{1,6}\s/.test(line) || /^[-*_]{3,}$/.test(line)) continue;
    const withoutPrefix = line.replace(LIST_PREFIX, '');
    const parts = withoutPrefix.split(/(?<=[。！？!?；;])\s*/);
    for (const part of parts) {
      const text = part.trim();
      if (!isMeaningful(text)) continue;
      const markers: number[] = [];
      for (const match of text.matchAll(MARKER)) {
        const value = Number(match[1]);
        if (Number.isInteger(value) && value > 0 && !markers.includes(value)) markers.push(value);
      }
      claims.push({ index: claims.length, text, markers });
    }
  }
  return claims;
}

/** 把核验结论按 `index` 对回句子：无标记 → uncited；有标记无结论 → unverified。 */
export function buildClaimChecks(
  claims: readonly Claim[],
  citationCount: number,
  judged: readonly JudgedClaim[] = [],
): ClaimCheck[] {
  const byIndex = new Map(judged.map((item) => [item.index, item]));
  return claims.map((claim) => {
    const markers = claim.markers.filter((marker) => marker >= 1 && marker <= citationCount);
    if (claim.markers.length === 0) {
      return { index: claim.index, text: claim.text, markers, level: 'uncited' as const };
    }
    const verdict = byIndex.get(claim.index);
    if (!verdict) {
      return { index: claim.index, text: claim.text, markers, level: 'unverified' as const };
    }
    return {
      index: claim.index,
      text: claim.text,
      markers,
      level: verdict.verdict,
      ...(verdict.reason ? { reason: verdict.reason } : {}),
    };
  });
}

export function countClaimChecks(checks: readonly ClaimCheck[]): ClaimCounts {
  const counts: ClaimCounts = {
    total: checks.length,
    supported: 0,
    partial: 0,
    unsupported: 0,
    uncited: 0,
    unverified: 0,
  };
  for (const check of checks) counts[check.level] += 1;
  return counts;
}

/** 核验失败：只要存在 unsupported 或 unverified 的句子，就不能视为核验通过。 */
export function claimCheckFailed(counts: ClaimCounts): boolean {
  return counts.unsupported > 0 || counts.unverified > 0;
}

/** blocking 模式且核验失败时禁止写入待验证；advisory 与 off 不阻断。 */
export function shouldBlockAdopt(
  mode: 'off' | 'advisory' | 'blocking',
  counts: ClaimCounts,
): boolean {
  return mode === 'blocking' && claimCheckFailed(counts);
}

export function badgeOf(level: ClaimLevel): ClaimBadge {
  switch (level) {
    case 'supported':
      return { label: '已核验', tone: 'ok' };
    case 'partial':
      return { label: '部分支持', tone: 'warn' };
    case 'unsupported':
      return { label: '核验未通过', tone: 'bad' };
    case 'uncited':
      return { label: '未标注引用', tone: 'warn' };
    default:
      return { label: '未核验', tone: 'muted' };
  }
}
