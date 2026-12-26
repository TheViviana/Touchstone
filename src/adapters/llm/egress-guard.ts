import { emptyPrivacyCounts, mergePrivacyCounts, redactJsonValue } from '@kernel';
import type { PrivacyCounts, PrivacyStats } from '@kernel';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface EgressGuard {
  /** 包装后的 fetch：开启时对 JSON 请求体中的字符串做隐私遮蔽，其余原样透传。 */
  fetch: FetchLike;
  /** 本次会话累计遮蔽统计（不落盘）。 */
  stats(): PrivacyStats;
}

export interface EgressGuardOptions {
  /** 未注入时使用 globalThis.fetch（浏览器预览）。 */
  fetch?: FetchLike;
  /** 每次请求实时读取开关，设置页保存后即时生效。 */
  enabled: () => boolean;
}

/**
 * 本地隐私网关（ADR 0053）：所有出网适配器共用同一 fetch 包装。
 * 只处理字符串形式的 JSON 请求体；非 JSON 字符串、FormData、二进制等直接透传。
 */
export function createEgressGuard(options: EgressGuardOptions): EgressGuard {
  const base = options.fetch ?? (globalThis.fetch as FetchLike);
  const counts: PrivacyCounts = emptyPrivacyCounts();
  let total = 0;

  function redactRequestBody(body: BodyInit | null | undefined): BodyInit | null | undefined {
    if (typeof body !== 'string') return body;
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return body;
    }
    const result = redactJsonValue(parsed);
    if (result.total === 0) return body;
    mergePrivacyCounts(counts, result.counts);
    total += result.total;
    return JSON.stringify(result.value);
  }

  return {
    fetch(input, init) {
      if (!options.enabled() || !init || init.body === undefined || init.body === null) {
        return base(input, init);
      }
      const nextBody = redactRequestBody(init.body);
      if (nextBody === init.body) return base(input, init);
      return base(input, { ...init, body: nextBody });
    },

    stats() {
      return { counts: { ...counts }, total };
    },
  };
}
