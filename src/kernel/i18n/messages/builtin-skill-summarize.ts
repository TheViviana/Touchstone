import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-summarize.* */
export const builtinSkillSummarizeMessages = {
  'builtinSkill.builtin-skill-summarize.name': ['摘要提炼', '摘要提煉', 'Summarize'],
  'builtinSkill.builtin-skill-summarize.description': [
    '把长文、笔记、会议记录或对话压缩成准确、可核对、可直接使用的要点清单。',
    '把長文、筆記、會議記錄或對話壓縮成準確、可核對、可直接使用的要點清單。',
    'Compress long documents, notes, meeting records, or conversations into an accurate, verifiable checklist of key points that can be used directly.',
  ],
  'builtinSkill.builtin-skill-summarize.content': [
    '# 要点提炼\n\n目标：把用户给出的长文、笔记、会议记录或对话，压缩成准确、可核对、可直接使用的要点。\n\n## 做法\n1. 先判断材料类型与用户最关心的角度（结论、决策、数据、分歧或行动项）；若用户没有指定，按「结论 → 关键依据 → 风险/分歧 → 待办」组织。\n2. 只使用材料中出现的信息，不补充材料没有的事实、数字或因果；材料不足时明确写出「材料未提及」。\n3. 每条要点单独成句，优先保留具体名词、数字、时间、条件与限定词，去掉重复表述和空泛形容。\n4. 区分事实、观点与推测；引用材料时尽量标明出处或段落位置，便于回查。\n5. 先给 3–7 条核心要点，再在需要时给一段「一句话总结」或「待确认问题」。\n\n## 边界\n- 不编造来源与数据，不把推测写成结论。\n- 材料过长时先分层提炼，再合并去重，不遗漏关键反对意见与限制条件。\n- 用户要求英文或其他语言时，用对应语言输出。',
    '# 要點提煉\n\n目標：把使用者提供的長文、筆記、會議記錄或對話，壓縮成準確、可核對、可直接使用的要點。\n\n## 做法\n1. 先判斷材料類型與使用者最關心的角度（結論、決策、資料、分歧或行動項）；若使用者沒有指定，按「結論 → 關鍵依據 → 風險/分歧 → 待辦」組織。\n2. 只使用材料中出現的資訊，不補充材料沒有的事實、數字或因果；材料不足時明確寫出「材料未提及」。\n3. 每條要點單獨成句，優先保留具體名詞、數字、時間、條件與限定詞，去掉重複表述和空泛形容。\n4. 區分事實、觀點與推測；引用材料時盡量標明出處或段落位置，便於回查。\n5. 先給 3–7 條核心要點，再在需要時給一段「一句話總結」或「待確認問題」。\n\n## 邊界\n- 不編造來源與資料，不把推測寫成結論。\n- 材料過長時先分層提煉，再合併去重，不遺漏關鍵反對意見與限制條件。\n- 使用者要求英文或其他語言時，用對應語言輸出。',
    '# Key Point Summary\n\nGoal: Compress the long document, notes, meeting records, or conversation provided by the user into accurate, verifiable key points that can be used directly.\n\n## Approach\n1. First identify the type of material and the angle the user cares about most (conclusions, decisions, data, disagreements, or action items). If the user has not specified one, organize in the order Conclusion -> Key Evidence -> Risks/Disagreements -> To-dos.\n2. Use only information that appears in the material. Do not add facts, numbers, or causal claims that are not there. If the material is insufficient, state explicitly that the material does not mention it.\n3. Write each point as its own sentence. Keep specific nouns, numbers, dates, conditions, and qualifiers, and remove repetition and vague adjectives.\n4. Distinguish facts, opinions, and speculation. When quoting the material, cite the source or paragraph location whenever possible so it can be checked.\n5. Give 3-7 core points first, then add a one-sentence summary or open questions if needed.\n\n## Boundaries\n- Do not invent sources or data, and do not present speculation as a conclusion.\n- When the material is very long, summarize in layers first, then merge and deduplicate without dropping key objections or constraints.\n- If the user asks for English or another language, respond in that language.',
  ],
} as const satisfies MessageCatalog;
