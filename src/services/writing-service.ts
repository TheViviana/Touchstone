/**
 * AI 写作服务：提示词包校验/保存，生成结果只返回提案（不直接写笔记），
 * 每次生成在 `.touchstone/generations/<id>.json` 记录模型、提示词哈希、耗时与 token 估算。
 */
import {
  TouchstoneError,
  buildVerdictSuggestionMessages,
  contentHashOf,
  estimateGenerationTokens,
  parsePromptPackYaml,
  parseVerdictSuggestion,
  renderPromptMessages,
  renderPromptVariables,
  renderPromptPackYaml,
  toTouchstoneError,
  validatePromptPackYaml,
} from '@kernel';
import type {
  GenerationRecord,
  PromptPack,
  PromptPackValidation,
  PromptVariableValues,
  Verdict,
  VerdictSuggestionDraft,
} from '@kernel';
import type {
  Clock,
  GenerationStore,
  IdGenerator,
  PromptPackStore,
  SecretStore,
  WritingModelPort,
} from '@ports';

export interface WritingServiceDeps {
  readonly packs: PromptPackStore;
  readonly model: WritingModelPort;
  readonly generations: GenerationStore;
  /** 桌面端本地凭据：生成前确认 oMLX API Key 已保存（ADR 0036）。 */
  readonly secrets?: SecretStore;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  /** 耗时计时源；测试注入递增时钟，默认 `Date.now`。 */
  readonly nowMs?: () => number;
  /** 模型路由：写作任务可用模型；为空时跟随提示词包/默认模型。 */
  readonly routeModel?: () => string;
  /** 提示词变量取值（`{{user_name}}` 等）。 */
  readonly promptContext?: () => PromptVariableValues;
}

export interface WritingPackSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: number;
  readonly valid: boolean;
}

export interface SavedPromptPack {
  readonly pack: PromptPack;
  readonly yaml: string;
}

export interface WritingProposal {
  readonly original: string;
  readonly proposal: string;
  readonly record: GenerationRecord;
  /** 思考过程（ADR 0050）：只用于当前轮折叠展示，不写入生成记录与正文。 */
  readonly reasoning?: string;
}

export interface GenerateWritingArgs {
  readonly noteId: string;
  readonly body: string;
  readonly packId: string;
  readonly instruction?: string;
  readonly signal?: AbortSignal;
  /** 本次选择的长期提示词/技能内容，追加到系统提示词。 */
  readonly extraPrompt?: string;
  /** 自动生成与收集的长期回忆，追加到系统提示词供改写参考。 */
  readonly memoryContext?: string;
}

export interface VerdictSuggestionArgs {
  readonly noteId: string;
  readonly title: string;
  readonly body: string;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly evidence: readonly string[];
  readonly signal?: AbortSignal;
}

export type VerdictSuggestion = VerdictSuggestionDraft;

export interface WritingService {
  listPacks(): Promise<WritingPackSummary[]>;
  loadPack(id: string): Promise<string | null>;
  /** 纯校验，供编辑区实时反馈；不写盘、不抛错。 */
  validatePack(yaml: string): PromptPackValidation;
  /** 校验通过后按规范格式保存，返回规范化 YAML 供编辑区替换。 */
  savePack(yaml: string): Promise<SavedPromptPack>;
  /** 生成改写提案：不写正文、不写记录以外的文件；接受写入由界面在确认后调用。 */
  generate(args: GenerateWritingArgs): Promise<WritingProposal>;
  /**
   * AI 结论建议草稿（ADR 0087）：只回传建议判定/理由/证据，不写结论记录、不改笔记判定、
   * 不写生成记录；因此界面的「填入草稿」与「保存结论记录」都必须由用户分别确认。
   */
  suggestVerdict(args: VerdictSuggestionArgs): Promise<VerdictSuggestion>;
  generations(): Promise<GenerationRecord[]>;
}

function summarize(id: string, yaml: string): WritingPackSummary {
  const result = validatePromptPackYaml(yaml);
  if (result.ok && result.pack !== null) {
    return {
      id: result.pack.id,
      name: result.pack.name,
      description: result.pack.description,
      version: result.pack.version,
      valid: true,
    };
  }
  return { id, name: id, description: 'YAML 校验未通过，请打开修正', version: 0, valid: false };
}

function modelError(error: unknown): TouchstoneError {
  const mapped = toTouchstoneError(error, 'LLM_UNAVAILABLE');
  if (mapped.code === 'LLM_AUTH_FAILED') {
    return mapped.message.includes('尚未配置')
      ? mapped
      : new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败：请检查设置中的 API Key 后重试');
  }
  return mapped;
}

export function createWritingService(deps: WritingServiceDeps): WritingService {
  const clock = deps.clock ?? { now: () => new Date().toISOString() };
  const ids = deps.ids ?? { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };
  const nowMs = deps.nowMs ?? (() => Date.now());
  const requireLlmKey = async (): Promise<void> => {
    if (!deps.secrets) return;
    let configured: boolean;
    try {
      configured = await deps.secrets.hasLlmKey();
    } catch (error) {
      throw toTouchstoneError(error, 'LLM_AUTH_FAILED');
    }
    if (!configured) {
      throw new TouchstoneError(
        'LLM_AUTH_FAILED',
        '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
      );
    }
  };

  return {
    async listPacks() {
      const packIds = await deps.packs.listIds();
      const summaries: WritingPackSummary[] = [];
      for (const id of [...new Set(packIds)].sort()) {
        const yaml = await deps.packs.load(id);
        if (yaml === null) continue;
        summaries.push(summarize(id, yaml));
      }
      return summaries;
    },

    async loadPack(id) {
      return deps.packs.load(id);
    },

    validatePack(yaml) {
      return validatePromptPackYaml(yaml);
    },

    async savePack(yaml) {
      const pack = parsePromptPackYaml(yaml);
      const canonical = renderPromptPackYaml(pack);
      await deps.packs.save(pack.id, canonical);
      return { pack, yaml: canonical };
    },

    async generate(args) {
      if (args.noteId.trim() === '') {
        throw new TouchstoneError('STATE_INVALID', '缺少笔记 id，无法记录本次生成');
      }
      const yaml = await deps.packs.load(args.packId);
      if (yaml === null) {
        throw new TouchstoneError('STATE_INVALID', `提示词包不存在：${args.packId}`);
      }
      const pack = parsePromptPackYaml(yaml);
      const promptContext = deps.promptContext?.();
      const render = (text: string): string =>
        promptContext ? renderPromptVariables(text, promptContext).text : text;
      const base = renderPromptMessages(pack, args.body, args.instruction ?? '');
      const systemBlocks = [render(base.system)];
      if (args.extraPrompt?.trim())
        systemBlocks.push(`本次提示词要求：\n${render(args.extraPrompt.trim())}`);
      if (args.memoryContext?.trim())
        systemBlocks.push(`长期回忆（供参考）：\n${render(args.memoryContext.trim())}`);
      const messages = { system: systemBlocks.join('\n\n'), user: base.user };
      await requireLlmKey();
      const promptText = `${messages.system}\n\n${messages.user}`;
      const promptHash = await contentHashOf(promptText);
      const startedAt = nowMs();
      const routed = deps.routeModel?.().trim() ?? '';
      // 优先级：写作路由 > 提示词包自带模型 > 由底层默认模型兜底。
      // 设置页显示的是"路由已生效"，所以路由一旦配置就必须压过包模型，否则界面与请求不一致。
      const effectiveModel = routed !== '' ? routed : pack.model?.trim() || undefined;
      let generated;
      try {
        generated = await deps.model.generate({
          system: messages.system,
          user: messages.user,
          ...(effectiveModel !== undefined ? { model: effectiveModel } : {}),
          ...(pack.temperature !== undefined ? { temperature: pack.temperature } : {}),
          ...(args.signal !== undefined ? { signal: args.signal } : {}),
        });
      } catch (error) {
        throw modelError(error);
      }
      const proposal = generated.content.trim();
      if (proposal === '') {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'AI 未返回改写内容，请重试');
      }
      const durationMs = Math.max(0, Math.round(nowMs() - startedAt));
      const model = generated.model.trim() || effectiveModel || 'default';
      const record: GenerationRecord = {
        version: 1,
        id: ids.next('gen'),
        noteId: args.noteId,
        packId: pack.id,
        model,
        promptHash,
        durationMs,
        tokenEstimate: estimateGenerationTokens(promptText, proposal),
        createdAt: clock.now(),
      };
      try {
        await deps.generations.save(record);
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
      return {
        original: args.body,
        proposal,
        record,
        ...(generated.reasoning ? { reasoning: generated.reasoning } : {}),
      };
    },

    async suggestVerdict(args) {
      if (args.noteId.trim() === '') {
        throw new TouchstoneError('STATE_INVALID', '缺少笔记 id，无法生成结论建议');
      }
      await requireLlmKey();
      const messages = buildVerdictSuggestionMessages({
        title: args.title,
        body: args.body,
        verdict: args.verdict,
        reason: args.reason,
        evidence: args.evidence,
      });
      const routed = deps.routeModel?.().trim() ?? '';
      let generated;
      try {
        generated = await deps.model.generate({
          system: messages.system,
          user: messages.user,
          ...(routed !== '' ? { model: routed } : {}),
          ...(args.signal !== undefined ? { signal: args.signal } : {}),
        });
      } catch (error) {
        throw modelError(error);
      }
      return parseVerdictSuggestion(generated.content);
    },

    async generations() {
      return deps.generations.list();
    },
  };
}
