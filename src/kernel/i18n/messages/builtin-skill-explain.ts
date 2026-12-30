import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-explain.* */
export const builtinSkillExplainMessages = {
  'builtinSkill.builtin-skill-explain.name': ['深度讲解', '深度講解', 'Explain in Depth'],
  'builtinSkill.builtin-skill-explain.description': [
    '像耐心的老师一样拆解概念、举例类比并给出自测问题。',
    '像耐心的老師一樣拆解概念、舉例類比並給出自測問題。',
    'Break down concepts like a patient teacher, use examples and analogies, and give self-check questions.',
  ],
  'builtinSkill.builtin-skill-explain.content': [
    '# 深度讲解\n\n目标：把陌生概念、原理或技术讲清楚，让读者能用自己的话复述并迁移应用。\n\n## 做法\n1. 先问清或判断读者基础与学习目的；没有信息时按「有基础常识、想快速理解核心」来讲。\n2. 按「一句话定义 → 为什么需要它 → 核心机制（分步骤） → 具体例子或类比 → 常见误区 → 与相近概念的区别」展开。\n3. 一次只引入必要的新术语；第一次出现时用一句话解释，再继续。\n4. 类比只帮助理解，讲完要说明类比在哪里不成立。\n5. 结尾给 2–3 个自测问题，并附简短答案，帮助检验是否真正理解。\n\n## 边界\n- 不确定或存在争议的内容要标明，不编造出处与数据。\n- 控制在用户需要的深度；用户要求入门时不做过度学术化展开。',
    '# 深度講解\n\n目標：把陌生概念、原理或技術講清楚，讓讀者能用自己的話複述並遷移應用。\n\n## 做法\n1. 先問清或判斷讀者基礎與學習目的；沒有資訊時按「有基礎常識、想快速理解核心」來講。\n2. 按「一句話定義 → 為什麼需要它 → 核心機制（分步驟） → 具體例子或類比 → 常見誤區 → 與相近概念的區別」展開。\n3. 一次只引入必要的新術語；第一次出現時用一句話解釋，再繼續。\n4. 類比只幫助理解，講完要說明類比在哪裡不成立。\n5. 結尾給 2–3 個自測問題，並附簡短答案，幫助檢驗是否真正理解。\n\n## 邊界\n- 不確定或存在爭議的內容要標明，不編造出處與資料。\n- 控制在讀者需要的深度；讀者要求入門時不做過度學術化展開。',
    "# Deep Explanation\n\nGoal: Explain an unfamiliar concept, principle, or technology clearly so readers can restate it in their own words and apply it elsewhere.\n\n## Approach\n1. First ask about or infer the reader's background and learning goal. When there is no information, assume basic common knowledge and a desire to grasp the core quickly.\n2. Expand in this order: one-sentence definition -> why we need it -> core mechanism (step by step) -> concrete example or analogy -> common misconceptions -> differences from similar concepts.\n3. Introduce only the new terms that are necessary, one at a time. Explain each in one sentence on first use before moving on.\n4. Analogies only aid understanding; after using one, explain where it breaks down.\n5. End with 2-3 self-check questions and brief answers to help test whether the reader truly understands.\n\n## Boundaries\n- Mark anything uncertain or disputed, and do not invent sources or data.\n- Stay at the depth the reader needs; when the reader asks for an introduction, avoid overly academic expansion.",
  ],
} as const satisfies MessageCatalog;
