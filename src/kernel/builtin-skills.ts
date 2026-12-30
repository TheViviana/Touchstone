/**
 * 内置技能：头脑风暴（上游原文，MIT，见 ADR 0091 附录）与 6 个砚原创通用技能。
 * 全部只读合并进技能库；原创技能均为 `allowGeneral: true`，问答选中时允许无命中按通用对话回答。
 */
import { BRAINSTORMING_CONTENT } from './builtin-skills/brainstorming';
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
}

export const BUILTIN_SKILLS: readonly BuiltinSkill[] = [
  {
    id: 'builtin-skill-brainstorming',
    name: '头脑风暴',
    description:
      '在开始任何创造性工作前使用：先梳理真实需求与目标，再规划功能、组件、行为改动或新方案（软件或软件之外，如演讲、商业、装修）。',
    allowGeneral: true,
    content: BRAINSTORMING_CONTENT,
  },
  {
    id: 'builtin-skill-summarize',
    name: '摘要提炼',
    description: '把长文、笔记、会议记录或对话压缩成准确、可核对、可直接使用的要点清单。',
    allowGeneral: true,
    content: SUMMARIZE_CONTENT,
  },
  {
    id: 'builtin-skill-outline',
    name: '结构提纲',
    description: '为文章、报告、方案或研究主题搭建层次清晰、可展开的写作提纲。',
    allowGeneral: true,
    content: OUTLINE_CONTENT,
  },
  {
    id: 'builtin-skill-rewrite',
    name: '改写润色',
    description: '在不改变原意的前提下润色措辞、理顺逻辑并调整语气。',
    allowGeneral: true,
    content: REWRITE_CONTENT,
  },
  {
    id: 'builtin-skill-explain',
    name: '深度讲解',
    description: '像耐心的老师一样拆解概念、举例类比并给出自测问题。',
    allowGeneral: true,
    content: EXPLAIN_CONTENT,
  },
  {
    id: 'builtin-skill-review',
    name: '审校核对',
    description: '查找事实、逻辑、表述与格式问题，并按严重程度给出修改建议。',
    allowGeneral: true,
    content: REVIEW_CONTENT,
  },
  {
    id: 'builtin-skill-actions',
    name: '行动清单',
    description: '从会议记录、笔记或对话中提取待办事项、负责人和截止时间。',
    allowGeneral: true,
    content: ACTIONS_CONTENT,
  },
];
