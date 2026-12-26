import { z } from 'zod';

/**
 * 受控工具清单（ADR 0055 / 方案 4a）：纯数据 + 参数校验，只描述不执行。
 * 4a 只开放四个内置工具；未列入白名单的工具一律拒绝，4b 的 MCP 工具不得复用此入口。
 */

export const AGENT_TOOL_NAMES = [
  'search_notes',
  'read_passage',
  'list_published',
  'propose_note',
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

/** 单次提问最多允许的工具轮次（模型调用次数）与单轮工具调用总数。 */
export const AGENT_MAX_ROUNDS = 3;
export const AGENT_MAX_TOOL_CALLS = 6;
/** 回填给模型的单条工具结果最大字符数，超出截断并附截断标记。 */
export const AGENT_RESULT_MAX_CHARS = 4000;
/** 模型给出的参数串上限，防止超大参数占满上下文。 */
export const AGENT_ARGS_MAX_CHARS = 4000;
/** 草稿正文上限。 */
export const AGENT_PROPOSE_MAX_CHARS = 20000;
/** 读取片段单次上限。 */
export const AGENT_PASSAGE_MAX_CHARS = 2000;

export interface AgentToolDefinition {
  name: AgentToolName;
  description: string;
  parameters: Record<string, unknown>;
  /** true 表示会产生工作区写入（只能进 staging，且必须用户确认）。 */
  write: boolean;
}

export const AGENT_TOOL_DEFINITIONS: readonly AgentToolDefinition[] = [
  {
    name: 'search_notes',
    description: '在已发布知识库中按关键词检索原文片段，返回文档标题、命中片段与可选的笔记 id。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词' },
        topK: { type: 'integer', minimum: 1, maximum: 10, description: '返回片段数，默认 5' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    write: false,
  },
  {
    name: 'read_passage',
    description:
      '按笔记 id 读取正文的一段内容；必须先通过 search_notes 或 list_published 得到 id。',
    parameters: {
      type: 'object',
      properties: {
        noteId: { type: 'string', description: '笔记 id' },
        offset: { type: 'integer', minimum: 0, description: '起始字符偏移，默认 0' },
        length: {
          type: 'integer',
          minimum: 1,
          maximum: AGENT_PASSAGE_MAX_CHARS,
          description: '读取字符数，默认 1200',
        },
      },
      required: ['noteId'],
      additionalProperties: false,
    },
    write: false,
  },
  {
    name: 'list_published',
    description: '列出当前已发布到知识库的文档标题与对应笔记 id。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    write: false,
  },
  {
    name: 'propose_note',
    description:
      '提出一篇新草稿。不会直接写入笔记库：草稿只会在用户点击确认后写入待审核区（staging/），由用户进入审核台处理。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '草稿标题' },
        markdown: { type: 'string', description: '草稿正文（Markdown）' },
      },
      required: ['title', 'markdown'],
      additionalProperties: false,
    },
    write: true,
  },
];

/** OpenAI 兼容 `tools` 声明，结构上可直接作为 `ToolSpec[]` 使用。 */
export const AGENT_TOOL_SPECS = AGENT_TOOL_DEFINITIONS.map((tool) => ({
  type: 'function' as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  },
}));

const searchNotesArgsSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
    topK: z.number().int().min(1).max(10).optional(),
  })
  .strict();

const readPassageArgsSchema = z
  .object({
    noteId: z.string().trim().min(1).max(120),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    length: z.number().int().min(1).max(AGENT_PASSAGE_MAX_CHARS).optional(),
  })
  .strict();

const listPublishedArgsSchema = z.object({}).strict();

const proposeNoteArgsSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    markdown: z.string().trim().min(1).max(AGENT_PROPOSE_MAX_CHARS),
  })
  .strict();

export interface AgentSearchArgs {
  query: string;
  topK?: number;
}
export interface AgentReadPassageArgs {
  noteId: string;
  offset?: number;
  length?: number;
}
export type AgentListPublishedArgs = Record<string, never>;
export interface AgentProposeNoteArgs {
  title: string;
  markdown: string;
}

export interface AgentParsedToolCall {
  name: AgentToolName;
  args: AgentSearchArgs | AgentReadPassageArgs | AgentListPublishedArgs | AgentProposeNoteArgs;
}

export type AgentToolParseResult =
  { ok: true; call: AgentParsedToolCall } | { ok: false; error: string };

export function isAgentToolName(name: string): name is AgentToolName {
  return (AGENT_TOOL_NAMES as readonly string[]).includes(name);
}

function parseArguments(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length > AGENT_ARGS_MAX_CHARS) {
    return { ok: false, error: `工具参数过长（上限 ${AGENT_ARGS_MAX_CHARS} 字符）` };
  }
  if (trimmed === '') return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(trimmed) as unknown };
  } catch {
    return { ok: false, error: '工具参数不是合法 JSON' };
  }
}

function schemaFor(name: AgentToolName): z.ZodTypeAny {
  switch (name) {
    case 'search_notes':
      return searchNotesArgsSchema;
    case 'read_passage':
      return readPassageArgsSchema;
    case 'list_published':
      return listPublishedArgsSchema;
    case 'propose_note':
      return proposeNoteArgsSchema;
  }
}

/**
 * 白名单 + 参数校验：未知工具、非法 JSON、多余字段或越界参数都在这里拒绝，
 * 绝不把原始参数直接交给执行器。校验失败只返回简短错误，不泄漏原始参数全文。
 */
export function parseAgentToolCall(input: {
  name: string;
  arguments: string;
}): AgentToolParseResult {
  const name = input.name.trim();
  if (!isAgentToolName(name)) {
    return { ok: false, error: `工具不在白名单：${name || '未命名工具'}` };
  }
  const parsed = parseArguments(input.arguments);
  if (!parsed.ok) return parsed;
  const checked = schemaFor(name).safeParse(parsed.value);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    const path = issue?.path.join('.') ?? '';
    return {
      ok: false,
      error: `工具参数不合法：${path ? `${path} ` : ''}${issue?.message ?? '格式错误'}`,
    };
  }
  return { ok: true, call: { name, args: checked.data as AgentParsedToolCall['args'] } };
}

/** 回填给模型的工具结果截断：保留前 N 字符并明确标注截断。 */
export function truncateToolResult(text: string, limit = AGENT_RESULT_MAX_CHARS): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n…（结果已截断，共 ${text.length} 字符）`;
}
/** 工具参数摘要：给界面工具卡与日志用，绝不回显密钥类内容（本清单参数不含密钥）。 */
export function summarizeAgentToolArgs(
  name: string,
  args:
    | AgentSearchArgs
    | AgentReadPassageArgs
    | AgentListPublishedArgs
    | AgentProposeNoteArgs
    | Record<string, unknown>,
): string {
  if (name === 'search_notes') {
    const input = args as Partial<AgentSearchArgs>;
    const topK = typeof input.topK === 'number' ? ` topK=${input.topK}` : '';
    return `query=${String(input.query ?? '').slice(0, 120)}${topK}`;
  }
  if (name === 'read_passage') {
    const input = args as Partial<AgentReadPassageArgs>;
    return `noteId=${input.noteId ?? ''} offset=${input.offset ?? 0} length=${input.length ?? 1200}`;
  }
  if (name === 'list_published') return '无参数';
  if (name === 'propose_note') {
    const input = args as Partial<AgentProposeNoteArgs>;
    return `标题=${String(input.title ?? '').slice(0, 60)}，正文 ${String(input.markdown ?? '').length} 字`;
  }
  return Object.keys(args).slice(0, 6).join(', ');
}
