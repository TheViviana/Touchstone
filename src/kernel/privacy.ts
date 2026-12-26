/**
 * 本地隐私网关（ADR 0053 / CL-205）：出网前对文本里的敏感形态串做确定性遮蔽。
 * 纯函数、零 IO；占位符固定为 [邮箱] / [手机号] / [IPv4] / [密钥]。
 */
export interface PrivacyCounts {
  email: number;
  phone: number;
  ipv4: number;
  secret: number;
}

export interface PrivacyStats {
  counts: PrivacyCounts;
  total: number;
}

export interface RedactionResult extends PrivacyStats {
  text: string;
}

export function emptyPrivacyCounts(): PrivacyCounts {
  return { email: 0, phone: 0, ipv4: 0, secret: 0 };
}

/** 密钥形态串：主流厂商前缀、Bearer 头与 PEM 私钥块。 */
const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/g,
];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IPV4 = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g;
// 中国大陆手机号，可带 +86 / 86 前缀与分隔符；前后不能紧邻数字，避免误伤长数字串。
const PHONE = /(?<!\d)(?:\+?86[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4}(?!\d)/g;

function replaceWithCounter(
  text: string,
  pattern: RegExp,
  placeholder: string,
  onMatch: () => void,
): string {
  return text.replace(pattern, (...args: unknown[]) => {
    const match = args[0] as string;
    // 带捕获组时 args[1..n] 是分组，占位符只用固定文本；计数每次匹配加一。
    if (match !== '') onMatch();
    return placeholder;
  });
}

/** 对单段文本做遮蔽：顺序固定为 密钥 → 邮箱 → IPv4 → 手机号，避免相互干扰。 */
export function redactText(text: string): RedactionResult {
  if (text === '') return { text, counts: emptyPrivacyCounts(), total: 0 };
  const counts = emptyPrivacyCounts();
  let output = text;
  for (const pattern of SECRET_PATTERNS) {
    output = replaceWithCounter(output, pattern, '[密钥]', () => {
      counts.secret += 1;
    });
  }
  output = replaceWithCounter(output, EMAIL, '[邮箱]', () => {
    counts.email += 1;
  });
  output = replaceWithCounter(output, IPV4, '[IPv4]', () => {
    counts.ipv4 += 1;
  });
  output = replaceWithCounter(output, PHONE, '[手机号]', () => {
    counts.phone += 1;
  });
  const total = counts.email + counts.phone + counts.ipv4 + counts.secret;
  return { text: output, counts, total };
}

export interface JsonRedactionResult {
  value: unknown;
  counts: PrivacyCounts;
  total: number;
}

/**
 * 递归遍历 JSON 值：只改写字符串值（含数组与嵌套对象），键名、数字与布尔值原样保留。
 * 结果不共享输入引用，调用方可安全序列化。
 */
export function redactJsonValue(value: unknown): JsonRedactionResult {
  const counts = emptyPrivacyCounts();
  const apply = (text: string): string => {
    const result = redactText(text);
    counts.email += result.counts.email;
    counts.phone += result.counts.phone;
    counts.ipv4 += result.counts.ipv4;
    counts.secret += result.counts.secret;
    return result.text;
  };
  const visit = (node: unknown): unknown => {
    if (typeof node === 'string') return apply(node);
    if (Array.isArray(node)) return node.map((item) => visit(item));
    if (typeof node === 'object' && node !== null) {
      const output: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(node as Record<string, unknown>)) {
        output[key] = visit(item);
      }
      return output;
    }
    return node;
  };
  const next = visit(value);
  const total = counts.email + counts.phone + counts.ipv4 + counts.secret;
  return { value: next, counts, total };
}

export function mergePrivacyCounts(target: PrivacyCounts, source: PrivacyCounts): PrivacyCounts {
  target.email += source.email;
  target.phone += source.phone;
  target.ipv4 += source.ipv4;
  target.secret += source.secret;
  return target;
}
