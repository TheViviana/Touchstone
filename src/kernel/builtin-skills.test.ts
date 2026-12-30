import { expect, test } from 'vitest';
import { BUILTIN_SKILLS, builtinSkills, localizeBuiltinSkill } from './builtin-skills';
import { ACTIONS_CONTENT } from './builtin-skills/actions';
import {
  BRAINSTORMING_CONTENT,
  BRAINSTORMING_CONTENT_ZH_HANT,
} from './builtin-skills/brainstorming';
import { EXPLAIN_CONTENT } from './builtin-skills/explain';
import { OUTLINE_CONTENT } from './builtin-skills/outline';
import { REVIEW_CONTENT } from './builtin-skills/review';
import { REWRITE_CONTENT } from './builtin-skills/rewrite';
import { SUMMARIZE_CONTENT } from './builtin-skills/summarize';
import { LOCALES, translate } from './i18n';
import type { MessageKey } from './i18n';

const EXPECTED_IDS = [
  'builtin-skill-brainstorming',
  'builtin-skill-summarize',
  'builtin-skill-outline',
  'builtin-skill-rewrite',
  'builtin-skill-explain',
  'builtin-skill-review',
  'builtin-skill-actions',
] as const;

const EXPECTED_ZH_HANS_NAMES = [
  '头脑风暴',
  '摘要提炼',
  '结构提纲',
  '改写润色',
  '深度讲解',
  '审校核对',
  '行动清单',
] as const;

const EXPECTED_ZH_HANS_DESCRIPTIONS = [
  '在开始任何创造性工作前使用：先梳理真实需求与目标，再规划功能、组件、行为改动或新方案（软件或软件之外，如演讲、商业、装修）。',
  '把长文、笔记、会议记录或对话压缩成准确、可核对、可直接使用的要点清单。',
  '为文章、报告、方案或研究主题搭建层次清晰、可展开的写作提纲。',
  '在不改变原意的前提下润色措辞、理顺逻辑并调整语气。',
  '像耐心的老师一样拆解概念、举例类比并给出自测问题。',
  '查找事实、逻辑、表述与格式问题，并按严重程度给出修改建议。',
  '从会议记录、笔记或对话中提取待办事项、负责人和截止时间。',
] as const;

const EXPECTED_ZH_HANS_CONTENTS = [
  BRAINSTORMING_CONTENT,
  SUMMARIZE_CONTENT,
  OUTLINE_CONTENT,
  REWRITE_CONTENT,
  EXPLAIN_CONTENT,
  REVIEW_CONTENT,
  ACTIONS_CONTENT,
] as const;

const EXPECTED_ZH_HANT_NAMES = [
  '腦力激盪',
  '摘要提煉',
  '結構提綱',
  '改寫潤色',
  '深度講解',
  '審校核對',
  '行動清單',
] as const;

const EXPECTED_EN_NAMES = [
  'Brainstorming',
  'Summarize',
  'Outline',
  'Rewrite & Polish',
  'Explain in Depth',
  'Review & Proofread',
  'Action Items',
] as const;

test('内置技能保留 7 个稳定 id 与 allowGeneral，简体名称/描述/正文逐字保持', () => {
  expect(BUILTIN_SKILLS.map((skill) => skill.id)).toEqual([...EXPECTED_IDS]);
  expect(BUILTIN_SKILLS.every((skill) => skill.allowGeneral)).toBe(true);
  expect(BUILTIN_SKILLS.map((skill) => skill.name)).toEqual([...EXPECTED_ZH_HANS_NAMES]);
  expect(BUILTIN_SKILLS.map((skill) => skill.description)).toEqual([
    ...EXPECTED_ZH_HANS_DESCRIPTIONS,
  ]);
  expect(BUILTIN_SKILLS.map((skill) => skill.content)).toEqual([...EXPECTED_ZH_HANS_CONTENTS]);
  const zhHans = builtinSkills();
  expect(zhHans).toHaveLength(7);
  expect(zhHans.map((skill) => skill.name)).toEqual([...EXPECTED_ZH_HANS_NAMES]);
  expect(zhHans.map((skill) => skill.description)).toEqual([...EXPECTED_ZH_HANS_DESCRIPTIONS]);
  expect(zhHans.map((skill) => skill.content)).toEqual([...EXPECTED_ZH_HANS_CONTENTS]);
});

test('三语名称/描述/正文非空且长度合理，语种切换保持 id 与顺序', () => {
  for (const locale of LOCALES) {
    const list = builtinSkills(locale);
    expect(list).toHaveLength(7);
    expect(list.map((skill) => skill.id)).toEqual([...EXPECTED_IDS]);
    expect(list.every((skill) => skill.allowGeneral)).toBe(true);
    for (const skill of list) {
      expect(skill.name.trim().length).toBeGreaterThan(0);
      expect(skill.name.length).toBeLessThanOrEqual(40);
      expect(skill.description.trim().length).toBeGreaterThan(10);
      expect(skill.description.length).toBeLessThanOrEqual(400);
      expect(skill.content.trim().length).toBeGreaterThan(100);
      expect(skill.content.startsWith('# ')).toBe(true);
    }
  }
  expect(builtinSkills('zh-Hans')).toEqual(builtinSkills());
  expect(builtinSkills('zh-Hant').map((skill) => skill.name)).toEqual([...EXPECTED_ZH_HANT_NAMES]);
  expect(builtinSkills('en').map((skill) => skill.name)).toEqual([...EXPECTED_EN_NAMES]);
  // 简体目录列与既有常量逐字一致（正文目录留档供门禁与后续维护校验）。
  for (const skill of BUILTIN_SKILLS.slice(1)) {
    expect(translate('zh-Hans', `builtinSkill.${skill.id}.content` as MessageKey)).toBe(
      skill.content,
    );
  }
});

test('英文列无中文字符且六个原创技能正文不含竖线', () => {
  for (const skill of builtinSkills('en')) {
    expect(skill.name).not.toMatch(/[\u4e00-\u9fff]/);
    expect(skill.description).not.toMatch(/[\u4e00-\u9fff]/);
    expect(skill.content).not.toMatch(/[\u4e00-\u9fff]/);
  }
  for (const skill of builtinSkills('en').slice(1)) {
    expect(skill.content).not.toContain('|');
  }
  for (const skill of builtinSkills('zh-Hant')) {
    expect(skill.content).toMatch(/[\u4e00-\u9fff]/);
  }
});

test('头脑风暴简体与英文共用 MIT 上游原文，繁体完整译文保留署名', () => {
  const brainstorming = BUILTIN_SKILLS[0]!;
  expect(brainstorming.locales['zh-Hans'].content).toBe(BRAINSTORMING_CONTENT);
  expect(brainstorming.locales.en.content).toBe(BRAINSTORMING_CONTENT);
  expect(brainstorming.content).toBe(BRAINSTORMING_CONTENT);
  expect(brainstorming.locales['zh-Hant'].content).toBe(BRAINSTORMING_CONTENT_ZH_HANT);
  expect(brainstorming.locales['zh-Hant'].content).toContain('Source: obra/superpowers (MIT)');
  expect(builtinSkills('en')[0]?.content).toBe(BRAINSTORMING_CONTENT);
  expect(builtinSkills('zh-Hant')[0]?.content).toContain('# 腦力激盪');
  expect(builtinSkills('zh-Hant')[0]?.content).toContain('<HARD-GATE>');
});

test('localizeBuiltinSkill 与内置 locales 一致，且不泄露给其他语种', () => {
  for (const skill of BUILTIN_SKILLS) {
    expect(skill.name).toBe(skill.locales['zh-Hans'].name);
    expect(skill.description).toBe(skill.locales['zh-Hans'].description);
    expect(skill.content).toBe(skill.locales['zh-Hans'].content);
    for (const locale of LOCALES) {
      const localized = localizeBuiltinSkill(skill, locale);
      expect(localized).toEqual({
        id: skill.id,
        name: skill.locales[locale].name,
        description: skill.locales[locale].description,
        content: skill.locales[locale].content,
        allowGeneral: skill.allowGeneral,
      });
      expect(localized.allowGeneral).toBe(true);
      expect(localized.id).toBe(skill.id);
    }
  }
});
