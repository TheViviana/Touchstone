import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-outline.* */
export const builtinSkillOutlineMessages = {
  'builtinSkill.builtin-skill-outline.name': ['结构提纲', '結構提綱', 'Outline'],
  'builtinSkill.builtin-skill-outline.description': [
    '为文章、报告、方案或研究主题搭建层次清晰、可展开的写作提纲。',
    '為文章、報告、方案或研究主題搭建層次清晰、可展開的寫作提綱。',
    'Build a clear, layered, expandable writing outline for an article, report, proposal, or research topic.',
  ],
  'builtinSkill.builtin-skill-outline.content': [
    '# 结构提纲\n\n目标：为文章、报告、方案、分享或研究主题搭建层次清晰、可展开的写作提纲。\n\n## 做法\n1. 先确认主题、目标读者、使用场景与期望篇幅；信息缺失时按最常见场景做最小假设并标明。\n2. 先给一句中心论点或核心目标，再拆出 3–5 个一级章节；一级章节之间尽量互斥且合起来能支撑中心论点。\n3. 每个一级章节下写 2–4 个二级要点，用短句说明「这一节要回答什么问题 / 放什么证据」，不写空标题。\n4. 标注每一节建议使用的材料、例子或数据来源；需要引用资料时以 [n] 标注。\n5. 最后列出写作顺序建议、预计字数分配与可能遗漏的风险点。\n\n## 边界\n- 不虚构用户没有提供的事实、案例或数据。\n- 提纲服务于写作，不展开成完整正文，除非用户明确要求。',
    '# 結構提綱\n\n目標：為文章、報告、方案、分享或研究主題搭建層次清晰、可展開的寫作提綱。\n\n## 做法\n1. 先確認主題、目標讀者、使用情境與期望篇幅；資訊缺失時按最常見情境做最小假設並標明。\n2. 先給一句中心論點或核心目標，再拆出 3–5 個一級章節；一級章節之間盡量互斥且合起來能支撐中心論點。\n3. 每個一級章節下寫 2–4 個二級要點，用短句說明「這一節要回答什麼問題 / 放什麼證據」，不寫空標題。\n4. 標註每一節建議使用的材料、例子或資料來源；需要引用資料時以 [n] 標註。\n5. 最後列出寫作順序建議、預計字數分配與可能遺漏的風險點。\n\n## 邊界\n- 不虛構使用者沒有提供的事實、案例或資料。\n- 提綱服務於寫作，不展開成完整正文，除非使用者明確要求。',
    '# Structural Outline\n\nGoal: Build a clear, layered, expandable writing outline for an article, report, proposal, talk, or research topic.\n\n## Approach\n1. First confirm the topic, target readers, usage context, and expected length. When information is missing, make the smallest reasonable assumption for the most common case and state it.\n2. Start with a one-sentence central argument or core goal, then break it into 3-5 top-level sections. Sections should be as mutually exclusive as possible while together supporting the central argument.\n3. Under each top-level section, write 2-4 second-level points. Use short sentences to say what question this section answers or what evidence goes in it; do not use empty headings.\n4. Note the materials, examples, or data sources recommended for each section. Mark citations as [n] when sources need to be referenced.\n5. End with a suggested writing order, an estimated word-count allocation, and risks that may have been overlooked.\n\n## Boundaries\n- Do not invent facts, cases, or data that the user did not provide.\n- The outline serves writing; do not expand it into full prose unless the user explicitly asks.',
  ],
} as const satisfies MessageCatalog;
