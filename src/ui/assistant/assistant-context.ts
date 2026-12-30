import { DEFAULT_LOCALE, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { AssistantScope, AssistantStores } from '@services';

/** 本次生成/提问启用的提示词与技能正文：两者都来自本机资料库，不访问外部服务。 */
function skillIdList(skillIds: string | readonly string[] | null | undefined): string[] {
  if (Array.isArray(skillIds)) return [...skillIds];
  return typeof skillIds === 'string' && skillIds !== '' ? [skillIds] : [];
}

export function buildExtraPrompt(
  assistant: AssistantStores,
  scope: AssistantScope,
  promptId: string | null,
  skillIds: string | readonly string[] | null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const parts: string[] = [];
  const prompt = promptId
    ? assistant.promptLibrary.get(scope, locale).find((item) => item.id === promptId)
    : undefined;
  if (prompt) parts.push(prompt.content);
  const library = assistant.skillLibrary.list(locale);
  for (const skillId of skillIdList(skillIds)) {
    const skill = library.find((item) => item.id === skillId);
    if (skill) {
      const prefix = translate(locale, 'chat.skill.contextPrefix', { name: skill.name });
      parts.push(`${prefix}\n${skill.content}`);
    }
  }
  return parts.join('\n\n');
}

/** 当前技能是否允许通用回答：跳过知识库无命中拒答并改用通用对话提示词（ADR 0091）；多技能任一允许即可。 */
export function selectedSkillAllowsGeneral(
  assistant: AssistantStores,
  skillIds: string | readonly string[] | null | undefined,
): boolean {
  const ids = skillIdList(skillIds);
  if (ids.length === 0) return false;
  return assistant.skillLibrary.list().some((item) => ids.includes(item.id) && item.allowGeneral);
}

/** 按当前问题召回长期回忆：向量模式失败自动回退关键词/全量拼接（ADR 0054）。 */
export function selectedMemoryContext(
  assistant: AssistantStores,
  scope: AssistantScope,
  query?: string,
): Promise<string> {
  return assistant.memoryStore.contextFor(scope, query);
}
