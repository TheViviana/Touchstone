/**
 * 内置技能：头脑风暴（上游原文，MIT，见 ADR 0091 附录）与 6 个砚原创通用技能。
 * 全部只读合并进技能库；原创技能均为 `allowGeneral: true`，问答选中时允许无命中按通用对话回答。
 * 三语名称/描述/正文见 `src/kernel/i18n/messages/builtin-skill-*.ts`；头脑风暴正文另见 `builtin-skills/brainstorming.ts`。
 */
import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale, MessageKey } from './i18n';
import { BRAINSTORMING_CONTENT_LOCALES } from './builtin-skills/brainstorming';
import { ACTIONS_CONTENT } from './builtin-skills/actions';
import { EXPLAIN_CONTENT } from './builtin-skills/explain';
import { OUTLINE_CONTENT } from './builtin-skills/outline';
import { REVIEW_CONTENT } from './builtin-skills/review';
import { REWRITE_CONTENT } from './builtin-skills/rewrite';
import { SUMMARIZE_CONTENT } from './builtin-skills/summarize';

export interface BuiltinSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly allowGeneral: boolean;
  readonly locales: Readonly<
    Record<Locale, { name: string; description: string; content: string }>
  >;
}

function catalogKey(id: string, field: 'name' | 'description' | 'content'): MessageKey {
  return `builtinSkill.${id}.${field}` as MessageKey;
}

function localizedText(id: string, field: 'name' | 'description', locale: Locale): string {
  return translate(locale, catalogKey(id, field));
}

function catalogContentLocales(
  id: string,
  zhHansContent: string,
): Readonly<Record<Locale, string>> {
  return {
    'zh-Hans': zhHansContent,
    'zh-Hant': translate('zh-Hant', catalogKey(id, 'content')),
    en: translate('en', catalogKey(id, 'content')),
  };
}

interface BuiltinSkillSeed {
  readonly id: string;
  readonly allowGeneral: boolean;
  readonly content: Readonly<Record<Locale, string>>;
}

const SEEDS: readonly BuiltinSkillSeed[] = [
  {
    id: 'builtin-skill-brainstorming',
    allowGeneral: true,
    content: BRAINSTORMING_CONTENT_LOCALES,
  },
  {
    id: 'builtin-skill-summarize',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-summarize', SUMMARIZE_CONTENT),
  },
  {
    id: 'builtin-skill-outline',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-outline', OUTLINE_CONTENT),
  },
  {
    id: 'builtin-skill-rewrite',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-rewrite', REWRITE_CONTENT),
  },
  {
    id: 'builtin-skill-explain',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-explain', EXPLAIN_CONTENT),
  },
  {
    id: 'builtin-skill-review',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-review', REVIEW_CONTENT),
  },
  {
    id: 'builtin-skill-actions',
    allowGeneral: true,
    content: catalogContentLocales('builtin-skill-actions', ACTIONS_CONTENT),
  },
];

function buildSkill(seed: BuiltinSkillSeed): BuiltinSkill {
  const text = (locale: Locale) => ({
    name: localizedText(seed.id, 'name', locale),
    description: localizedText(seed.id, 'description', locale),
    content: seed.content[locale],
  });
  const locales = {
    'zh-Hans': text('zh-Hans'),
    'zh-Hant': text('zh-Hant'),
    en: text('en'),
  };
  const primary = locales['zh-Hans'];
  return {
    id: seed.id,
    name: primary.name,
    description: primary.description,
    content: primary.content,
    allowGeneral: seed.allowGeneral,
    locales,
  };
}

export const BUILTIN_SKILLS: readonly BuiltinSkill[] = SEEDS.map(buildSkill);

/** 按 locale 取内置技能的名称、描述与正文；id 与 allowGeneral 不随语言变化。 */
export function localizeBuiltinSkill(
  skill: BuiltinSkill,
  locale: Locale,
): { id: string; name: string; description: string; content: string; allowGeneral: boolean } {
  const text = skill.locales[locale];
  return {
    id: skill.id,
    name: text.name,
    description: text.description,
    content: text.content,
    allowGeneral: skill.allowGeneral,
  };
}

/** 返回按 locale 本地化的内置技能列表（顺序固定）。 */
export function builtinSkills(locale: Locale = DEFAULT_LOCALE): ReadonlyArray<{
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly allowGeneral: boolean;
}> {
  return BUILTIN_SKILLS.map((skill) => localizeBuiltinSkill(skill, locale));
}
