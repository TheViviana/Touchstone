import { memoryStore, promptLibrary, skillLibrary } from '@services';
import type { AssistantScope } from '@services';

/** 本次生成/提问启用的提示词与技能正文：两者都来自本机资料库，不访问外部服务。 */
export function buildExtraPrompt(
  scope: AssistantScope,
  promptId: string | null,
  skillId: string | null,
): string {
  const parts: string[] = [];
  const prompt = promptId
    ? promptLibrary.get(scope).find((item) => item.id === promptId)
    : undefined;
  if (prompt) parts.push(prompt.content);
  const skill = skillId ? skillLibrary.list().find((item) => item.id === skillId) : undefined;
  if (skill) parts.push(`技能「${skill.name}」：\n${skill.content}`);
  return parts.join('\n\n');
}

export function selectedMemoryContext(scope: AssistantScope): string {
  return memoryStore.context(scope);
}
