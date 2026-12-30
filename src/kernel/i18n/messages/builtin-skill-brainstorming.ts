import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-brainstorming.*（正文为上游 MIT 原文与繁体译文，见 builtin-skills/brainstorming.ts） */
export const builtinSkillBrainstormingMessages = {
  'builtinSkill.builtin-skill-brainstorming.name': ['头脑风暴', '腦力激盪', 'Brainstorming'],
  'builtinSkill.builtin-skill-brainstorming.description': [
    '在开始任何创造性工作前使用：先梳理真实需求与目标，再规划功能、组件、行为改动或新方案（软件或软件之外，如演讲、商业、装修）。',
    '在開始任何創造性工作前使用：先釐清真實需求與目標，再規劃功能、元件、行為變更或新方案（軟體或軟體之外，如演講、商業、裝修）。',
    'Use before starting any creative work: first clarify the real needs and goals, then plan features, components, behavior changes, or new approaches (in software or beyond, such as a talk, a business, or a home renovation).',
  ],
} as const satisfies MessageCatalog;
