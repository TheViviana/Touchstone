import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-rewrite.* */
export const builtinSkillRewriteMessages = {
  'builtinSkill.builtin-skill-rewrite.name': ['改写润色', '改寫潤色', 'Rewrite & Polish'],
  'builtinSkill.builtin-skill-rewrite.description': [
    '在不改变原意的前提下润色措辞、理顺逻辑并调整语气。',
    '在不改變原意的前提下潤色措辭、理順邏輯並調整語氣。',
    'Polish wording, smooth out logic, and adjust tone without changing the original meaning.',
  ],
  'builtinSkill.builtin-skill-rewrite.content': [
    '# 改写润色\n\n目标：在不改变原意与关键事实的前提下，让文字更准确、通顺、得体。\n\n## 做法\n1. 先判断文本用途、目标读者和期望语气（正式、简洁、温和、学术等）；用户未说明时保留原文语气。\n2. 保留原文的事实、数字、专有名词、结论和限定条件，不擅自增删观点，不夸大或弱化原意。\n3. 优先处理语序、重复、指代不清、搭配不当和过长句；把长句拆成短句，让逻辑连接更明确。\n4. 输出顺序：先给润色后的完整文本；再用简短列表说明主要改动（只列影响表达的改动，不逐字罗列）。\n5. 如发现原文存在事实矛盾或逻辑跳跃，单独列在「需要确认」中，不自行改写事实。\n\n## 边界\n- 不做与润色无关的内容扩写。\n- 用户只要局部修改时，只改指定段落并保持其余原文不变。',
    '# 改寫潤色\n\n目標：在不改變原意與關鍵事實的前提下，讓文字更準確、通順、得體。\n\n## 做法\n1. 先判斷文字用途、目標讀者和期望語氣（正式、簡潔、溫和、學術等）；使用者未說明時保留原文語氣。\n2. 保留原文的事實、數字、專有名詞、結論和限定條件，不擅自增刪觀點，不誇大或弱化原意。\n3. 優先處理語序、重複、指代不清、搭配不當和過長句；把長句拆成短句，讓邏輯連結更明確。\n4. 輸出順序：先給潤色後的完整文字；再用簡短清單說明主要改動（只列影響表達的改動，不逐字羅列）。\n5. 如發現原文存在事實矛盾或邏輯跳躍，單獨列在「需要確認」中，不自行改寫事實。\n\n## 邊界\n- 不做與潤色無關的內容擴寫。\n- 使用者只要局部修改時，只改指定段落並保持其餘原文不變。',
    '# Rewrite and Polish\n\nGoal: Make the text more accurate, fluent, and appropriate without changing the original meaning or key facts.\n\n## Approach\n1. First identify the text\'s purpose, target readers, and expected tone (formal, concise, gentle, academic, and so on). If the user does not specify, keep the original tone.\n2. Preserve the original facts, numbers, proper nouns, conclusions, and qualifiers. Do not add or remove opinions, and do not exaggerate or weaken the original meaning.\n3. Prioritize word order, repetition, unclear references, awkward collocations, and overly long sentences. Split long sentences into shorter ones so the logical connections are clearer.\n4. Output order: first provide the full polished text, then briefly list the main changes. List only changes that affect expression, not every word-level edit.\n5. If you find factual contradictions or logical gaps in the original, list them separately under "Needs confirmation" instead of rewriting the facts yourself.\n\n## Boundaries\n- Do not expand the content beyond what polishing requires.\n- When the user only wants a partial edit, change only the specified paragraphs and leave the rest of the original unchanged.',
  ],
} as const satisfies MessageCatalog;
