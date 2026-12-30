/**
 * 结论检验 AI 建议草稿（ADR 0087）：纯函数组装提示词并解析模型输出。
 * 边界：这里只产出「建议草稿」，不写结论记录、不改笔记判定；是否填入与保存由界面用户确认。
 */
import { TouchstoneError } from './errors';
import { verdictLabel } from './note';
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

const SYSTEM_PROMPT = [
  '你是笔记结论检验的审阅助手。请阅读笔记正文与已有结论记录，给出「支持 / 证伪 / 待验证」三态中的一个建议判定，并起草理由与证据。',
  '规则：',
  '1. 只依据笔记正文和已记录的证据；不要编造来源、页码、链接或引文。',
  '2. 「证伪」表示笔记承载的主张已被证据推翻，理由写明反例或矛盾点；「待验证」表示依据不足。',
  '3. 证据每行一条，沿用这些写法：第 12 页 / p.12、https://…、[[笔记标题]]、> 原文引用、或简短手写说明。',
  '4. 只输出一个 JSON 对象，不要 Markdown 代码块或额外解释；字段：{"verdict":"supported|refuted|open","reason":"不超过1000字的理由","evidence":["证据行"]}。',
].join('\n');

/** 组装结论建议的两段消息：system 固定规则，user 带标题、当前判定/记录与正文（超长截断）。 */
export function buildVerdictSuggestionMessages(input: VerdictSuggestionInput): {
  system: string;
  user: string;
} {
  const evidence = parseEvidenceLines(input.evidence).map((item) => item.text);
  const body =
    input.body.length > BODY_LIMIT
      ? `${input.body.slice(0, BODY_LIMIT)}\n…（正文过长已截断）`
      : input.body;
  const user = [
    `# 笔记：${input.title.trim() || '（无标题）'}`,
    `当前判定：${verdictLabel(input.verdict)}`,
    `已有理由：${input.reason.trim() || '（未填写）'}`,
    `已有证据：${evidence.length > 0 ? `\n${evidence.map((line) => `- ${line}`).join('\n')}` : '（未填写）'}`,
    '',
    '## 笔记正文',
    body || '（正文为空）',
  ].join('\n');
  return { system: SYSTEM_PROMPT, user };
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
export function parseVerdictSuggestion(raw: string): VerdictSuggestionDraft {
  const parsed = extractJsonObject(raw);
  if (!parsed) throw invalid('AI 返回的结论建议格式无法解析，请重试');
  const rawVerdict = typeof parsed.verdict === 'string' ? parsed.verdict.trim() : '';
  const verdict = VERDICT_ALIASES[rawVerdict] ?? VERDICT_ALIASES[rawVerdict.toLowerCase()];
  if (!verdict) throw invalid('AI 未返回有效的建议判定，请重试');
  const reason =
    typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, REASON_LIMIT) : '';
  const evidence = parseDraftEvidence(parsed.evidence);
  if (reason === '' && evidence.length === 0) {
    throw invalid('AI 未返回可用的建议内容，请重试');
  }
  return { verdict, reason, evidence };
}
