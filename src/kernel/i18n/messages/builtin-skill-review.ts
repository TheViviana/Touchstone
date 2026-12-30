import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-review.* */
export const builtinSkillReviewMessages = {
  'builtinSkill.builtin-skill-review.name': ['审校核对', '審校核對', 'Review & Proofread'],
  'builtinSkill.builtin-skill-review.description': [
    '查找事实、逻辑、表述与格式问题，并按严重程度给出修改建议。',
    '查找事實、邏輯、表述與格式問題，並按嚴重程度給出修改建議。',
    'Find issues in facts, logic, wording, and formatting, and suggest fixes ordered by severity.',
  ],
  'builtinSkill.builtin-skill-review.content': [
    '# 审校核对\n\n目标：对文稿、方案或笔记做编辑审校，找出影响准确性与可读性的问题并给出可执行修改建议。\n\n## 做法\n1. 通读全文，先列出整体判断：主题是否清楚、结构是否连贯、结论是否有依据。\n2. 按类别逐项检查并引用原句：\n   - 事实与数据：前后是否一致，是否有来源或限定条件；\n   - 逻辑：论点与论据是否匹配，有无跳跃、循环论证或遗漏反例；\n   - 表述：歧义、病句、重复、术语不统一；\n   - 格式与体例：标题层级、编号、引用标注、日期与单位。\n3. 每条问题标注严重程度（高/中/低）与修改建议；高严重度优先，最多列 10 条，避免吹毛求疵。\n4. 没有发现问题的类别明确写「未发现问题」，不要为凑数硬找。\n\n## 边界\n- 不直接改写全文，除非用户要求；默认给出问题清单与建议。\n- 无法核实时标明「需核实」，不把猜测当事实。',
    '# 審校核對\n\n目標：對文稿、方案或筆記做編輯審校，找出影響準確性與可讀性的問題並給出可執行修改建議。\n\n## 做法\n1. 通讀全文，先列出整體判斷：主題是否清楚、結構是否連貫、結論是否有依據。\n2. 按類別逐項檢查並引用原句：\n   - 事實與資料：前後是否一致，是否有來源或限定條件；\n   - 邏輯：論點與論據是否匹配，有無跳躍、循環論證或遺漏反例；\n   - 表述：歧義、病句、重複、術語不統一；\n   - 格式與體例：標題層級、編號、引用標註、日期與單位。\n3. 每條問題標註嚴重程度（高/中/低）與修改建議；高嚴重度優先，最多列 10 條，避免吹毛求疵。\n4. 沒有發現問題的類別明確寫「未發現問題」，不要為湊數硬找。\n\n## 邊界\n- 不直接改寫全文，除非使用者要求；預設給出問題清單與建議。\n- 無法核實時標明「需核實」，不把猜測當事實。',
    '# Review and Proofread\n\nGoal: Editorially review a manuscript, proposal, or note, find issues that affect accuracy and readability, and give actionable revision suggestions.\n\n## Approach\n1. Read the whole text first and list your overall judgment: is the topic clear, is the structure coherent, and are the conclusions supported?\n2. Check category by category and quote the original sentence:\n   - Facts and data: are they consistent, and are sources or qualifiers given?\n   - Logic: do claims and evidence match, and are there gaps, circular arguments, or missing counterexamples?\n   - Wording: ambiguity, grammatical errors, repetition, inconsistent terminology.\n   - Format and style: heading levels, numbering, citation markers, dates, and units.\n3. Mark each issue with severity (high/medium/low) and a suggested fix. Prioritize high-severity issues, list at most 10 items, and avoid nitpicking.\n4. For any category with no issues, explicitly write "No issues found"; do not invent problems just to fill space.\n\n## Boundaries\n- Do not rewrite the whole text unless the user asks; by default give an issue list with suggestions.\n- Mark anything you cannot verify as "Needs verification", and do not treat guesses as facts.',
  ],
} as const satisfies MessageCatalog;
