import type { MessageCatalog } from '../types';

/** builtinSkill.builtin-skill-actions.* */
export const builtinSkillActionsMessages = {
  'builtinSkill.builtin-skill-actions.name': ['行动清单', '行動清單', 'Action Items'],
  'builtinSkill.builtin-skill-actions.description': [
    '从会议记录、笔记或对话中提取待办事项、负责人和截止时间。',
    '從會議記錄、筆記或對話中提取待辦事項、負責人和截止時間。',
    'Extract action items, owners, and due dates from meeting records, notes, or conversations.',
  ],
  'builtinSkill.builtin-skill-actions.content': [
    '# 行动清单\n\n目标：从会议记录、聊天、笔记或项目材料中提取可执行的待办事项，避免遗漏责任人与时间。\n\n## 做法\n1. 通读材料，识别明确的行动项、决定、风险与待确认问题。\n2. 每条行动项包含：做什么（动词开头、具体可验收）、负责人（材料未写明则标「待定」）、截止时间（材料未写明则标「待定」）、来源或上下文。\n3. 用表格或清单输出，按截止时间或优先级排序；把「已完成」与「待办」分开。\n4. 单独列出「决定事项」「风险与阻塞」「待确认问题」，不要与待办混在一起。\n5. 只保留材料中真实出现或可直接推断的事项；推断内容标注「推断」。\n\n## 边界\n- 不虚构负责人、日期或承诺。\n- 材料中没有行动项时直接说明，不硬凑任务。',
    '# 行動清單\n\n目標：從會議記錄、聊天、筆記或專案材料中提取可執行的待辦事項，避免遺漏負責人與時間。\n\n## 做法\n1. 通讀材料，識別明確的行動項、決定、風險與待確認問題。\n2. 每條行動項包含：做什麼（動詞開頭、具體可驗收）、負責人（材料未寫明則標「待定」）、截止時間（材料未寫明則標「待定」）、來源或上下文。\n3. 用表格或清單輸出，按截止時間或優先級排序；把「已完成」與「待辦」分開。\n4. 單獨列出「決策事項」「風險與阻塞」「待確認問題」，不要與待辦混在一起。\n5. 只保留材料中真實出現或可直接推斷的事項；推斷內容標註「推斷」。\n\n## 邊界\n- 不虛構負責人、日期或承諾。\n- 材料中沒有行動項時直接說明，不硬湊任務。',
    '# Action Items\n\nGoal: Extract actionable to-dos from meeting records, chats, notes, or project materials without missing owners or due dates.\n\n## Approach\n1. Read the material through and identify explicit action items, decisions, risks, and open questions.\n2. Each action item includes: what to do (start with a verb, concrete and verifiable), owner (mark "TBD" if not stated), due date (mark "TBD" if not stated), and source or context.\n3. Output as a table or a list, sorted by due date or priority. Keep "done" and "to do" separate.\n4. List "Decisions", "Risks and blockers", and "Open questions" separately instead of mixing them with the to-dos.\n5. Keep only items that actually appear in the material or can be directly inferred. Mark inferred items as "inferred".\n\n## Boundaries\n- Do not invent owners, dates, or commitments.\n- If the material contains no action items, say so directly without padding the list.',
  ],
} as const satisfies MessageCatalog;
