/**
 * 结论检验 AI 建议草稿（ADR 0087）：纯函数组装提示词并解析模型输出。
 * 边界：这里只产出「建议草稿」，不写结论记录、不改笔记判定；是否填入与保存由界面用户确认。
 */
import { TouchstoneError } from './errors';
import { applyOutputLanguage, translate } from './i18n';
import type { Locale } from './i18n';
import type { Verdict } from './note-meta';
import { extractJsonObject } from './structured';
import { parseEvidenceLines, sanitizeEvidenceList } from './verdict-evidence';

export interface VerdictSuggestionInput {
  readonly title: string;
  readonly body: string;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly evidence: readonly string[];
}

export interface VerdictSuggestionDraft {
  readonly verdict: Verdict;
  readonly reason: string;
  /** 证据行文本（每行一条，沿用结构化解析支持的写法），最多 20 条、每条 300 字。 */
  readonly evidence: string[];
}

const BODY_LIMIT = 8000;
const REASON_LIMIT = 1000;

const VERDICT_ALIASES: Readonly<Record<string, Verdict>> = {
  supported: 'supported',
  支持: 'supported',
  refuted: 'refuted',
  证伪: 'refuted',
  open: 'open',
  待验证: 'open',
};

function verdictText(verdict: Verdict, locale: Locale): string {
  if (verdict === 'supported') return translate(locale, 'workspace.verdict.supported');
  if (verdict === 'refuted') return translate(locale, 'workspace.verdict.refuted');
  return translate(locale, 'workspace.verdict.open');
}

/** 组装结论建议的两段消息：system 固定规则，user 带标题、当前判定/记录与正文（超长截断）。 */
export function buildVerdictSuggestionMessages(
  input: VerdictSuggestionInput,
  locale: Locale = 'zh-Hans',
): {
  system: string;
  user: string;
} {
  const evidence = parseEvidenceLines(input.evidence).map((item) => item.text);
  const body =
    input.body.length > BODY_LIMIT
      ? `${input.body.slice(0, BODY_LIMIT)}\n${translate(locale, 'system.verdict.user.truncated')}`
      : input.body;
  const title = input.title.trim() || translate(locale, 'system.verdict.user.untitled');
  const reason = input.reason.trim() || translate(locale, 'system.verdict.user.empty');
  const evidenceText =
    evidence.length > 0
      ? `\n${evidence.map((line) => `- ${line}`).join('\n')}`
      : translate(locale, 'system.verdict.user.empty');
  const user = [
    translate(locale, 'system.verdict.user.title', { title }),
    translate(locale, 'system.verdict.user.verdict', {
      verdict: verdictText(input.verdict, locale),
    }),
    translate(locale, 'system.verdict.user.reason', { reason }),
    translate(locale, 'system.verdict.user.evidence', { evidence: evidenceText }),
    '',
    translate(locale, 'system.verdict.user.bodyHeading'),
    body || translate(locale, 'system.verdict.user.emptyBody'),
  ].join('\n');
  const system = applyOutputLanguage(translate(locale, 'system.verdict.systemPrompt'), locale);
  return { system, user };
}

function parseDraftEvidence(value: unknown): string[] {
  if (typeof value === 'string') {
    return sanitizeEvidenceList(value.split('\n')).map((item) => item.text);
  }
  if (Array.isArray(value)) {
    return sanitizeEvidenceList(value).map((item) => item.text);
  }
  return [];
}

function invalid(message: string): TouchstoneError {
  return new TouchstoneError('LLM_UNAVAILABLE', message);
}

/** 解析模型输出为建议草稿；容忍 Markdown 代码围栏与前后说明，非法结构抛 LLM_UNAVAILABLE。 */
export function parseVerdictSuggestion(
  raw: string,
  locale: Locale = 'zh-Hans',
): VerdictSuggestionDraft {
  const parsed = extractJsonObject(raw);
  if (!parsed) throw invalid(translate(locale, 'system.verdict.error.parse'));
  const rawVerdict = typeof parsed.verdict === 'string' ? parsed.verdict.trim() : '';
  const verdict = VERDICT_ALIASES[rawVerdict] ?? VERDICT_ALIASES[rawVerdict.toLowerCase()];
  if (!verdict) throw invalid(translate(locale, 'system.verdict.error.verdict'));
  const reason =
    typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, REASON_LIMIT) : '';
  const evidence = parseDraftEvidence(parsed.evidence);
  if (reason === '' && evidence.length === 0) {
    throw invalid(translate(locale, 'system.verdict.error.content'));
  }
  return { verdict, reason, evidence };
}
