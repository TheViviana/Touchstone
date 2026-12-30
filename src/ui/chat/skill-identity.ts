import type { IconName } from '../shell/Icon';

const TONE_COUNT = 8;
const CUSTOM_ICONS: readonly IconName[] = [
  'pencil',
  'file-text',
  'search',
  'image',
  'folder',
  'clock',
  'translate',
  'speaker',
  'database',
  'eye',
];

const BUILTIN_STYLE: Record<string, { tone: number; icon: IconName }> = {
  'builtin-skill-brainstorming': { tone: 0, icon: 'sparkles' },
  'builtin-skill-summarize': { tone: 1, icon: 'list' },
  'builtin-skill-outline': { tone: 2, icon: 'outline' },
  'builtin-skill-rewrite': { tone: 3, icon: 'pencil' },
  'builtin-skill-explain': { tone: 4, icon: 'book-open' },
  'builtin-skill-review': { tone: 5, icon: 'check' },
  'builtin-skill-actions': { tone: 6, icon: 'list-checks' },
};

export interface SkillVisual {
  /** 0–7，对应 `.skill-tone-N` 的图标/名称配色。 */
  tone: number;
  icon: IconName;
}

/** 内置技能用固定图标与色相；用户技能按 id 哈希稳定分配，避免每次重渲染跳色。 */
export function skillVisual(skill: { id: string }): SkillVisual {
  const preset = BUILTIN_STYLE[skill.id];
  if (preset) return preset;
  let hash = 0;
  for (let index = 0; index < skill.id.length; index += 1) {
    hash = (hash * 31 + skill.id.charCodeAt(index)) >>> 0;
  }
  const iconIndex = hash % CUSTOM_ICONS.length;
  return {
    tone: Math.floor(hash / CUSTOM_ICONS.length) % TONE_COUNT,
    icon: CUSTOM_ICONS[iconIndex]!,
  };
}
