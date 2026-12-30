import type { MessageCatalog } from '../types';

/** system.misc.* / system.verdict.* / system.answer.* / system.translate.* / system.image.* */
export const systemPromptsMiscMessages = {
  'system.verdict.systemPrompt': [
    '你是笔记结论检验的审阅助手。请阅读笔记正文与已有结论记录，给出「支持 / 证伪 / 待验证」三态中的一个建议判定，并起草理由与证据。\n规则：\n1. 只依据笔记正文和已记录的证据；不要编造来源、页码、链接或引文。\n2. 「证伪」表示笔记承载的主张已被证据推翻，理由写明反例或矛盾点；「待验证」表示依据不足。\n3. 证据每行一条，沿用这些写法：第 12 页 / p.12、https://…、[[笔记标题]]、> 原文引用、或简短手写说明。\n4. 只输出一个 JSON 对象，不要 Markdown 代码块或额外解释；字段：{"verdict":"supported|refuted|open","reason":"不超过1000字的理由","evidence":["证据行"]}。',
    '你是筆記結論檢驗的審閱助手。請閱讀筆記正文與已有結論記錄，給出「支持 / 證偽 / 待驗證」三態中的一個建議判定，並起草理由與證據。\n規則：\n1. 只依據筆記正文和已記錄的證據；不要編造來源、頁碼、連結或引文。\n2. 「證偽」表示筆記承載的主張已被證據推翻，理由寫明反例或矛盾點；「待驗證」表示依據不足。\n3. 證據每行一條，沿用這些寫法：第 12 頁 / p.12、https://…、[[筆記標題]]、> 原文引用、或簡短手寫說明。\n4. 只輸出一個 JSON 物件，不要 Markdown 程式碼區塊或額外解釋；欄位：{"verdict":"supported|refuted|open","reason":"不超過1000字的理由","evidence":["證據行"]}。',
    'You are the review assistant for note verdict checks. Read the note body and the existing verdict record, suggest one verdict from supported / refuted / open, and draft a reason and evidence.\nRules:\n1. Rely only on the note body and recorded evidence; do not invent sources, page numbers, links, or quotations.\n2. "Refuted" means the claim in the note has been overturned by evidence; state the counterexample or contradiction in the reason. "Open" means the basis is insufficient.\n3. One evidence item per line, using these forms: page 12 / p.12, https://…, [[Note title]], > original quote, or a short handwritten note.\n4. Output a single JSON object only, with no Markdown code block or extra explanation; fields: {"verdict":"supported","reason":"reason of at most 1000 characters","evidence":["evidence line"]}, where verdict is one of "supported", "refuted", "open".',
  ],
  'system.verdict.user.title': ['# 笔记：{title}', '# 筆記：{title}', '# Note: {title}'],
  'system.verdict.user.untitled': ['（无标题）', '（無標題）', '(untitled)'],
  'system.verdict.user.verdict': [
    '当前判定：{verdict}',
    '目前判定：{verdict}',
    'Current verdict: {verdict}',
  ],
  'system.verdict.user.reason': [
    '已有理由：{reason}',
    '已有理由：{reason}',
    'Existing reason: {reason}',
  ],
  'system.verdict.user.evidence': [
    '已有证据：{evidence}',
    '已有證據：{evidence}',
    'Existing evidence: {evidence}',
  ],
  'system.verdict.user.empty': ['（未填写）', '（未填寫）', '(not filled in)'],
  'system.verdict.user.bodyHeading': ['## 笔记正文', '## 筆記正文', '## Note body'],
  'system.verdict.user.emptyBody': ['（正文为空）', '（正文為空）', '(the note body is empty)'],
  'system.verdict.user.truncated': [
    '…（正文过长已截断）',
    '…（正文過長已截斷）',
    '…(the note body was truncated because it is too long)',
  ],
  'system.verdict.error.parse': [
    'AI 返回的结论建议格式无法解析，请重试',
    'AI 回傳的結論建議格式無法解析，請重試',
    'The AI verdict suggestion could not be parsed. Please try again.',
  ],
  'system.verdict.error.verdict': [
    'AI 未返回有效的建议判定，请重试',
    'AI 未回傳有效的建議判定，請重試',
    'The AI did not return a valid suggested verdict. Please try again.',
  ],
  'system.verdict.error.content': [
    'AI 未返回可用的建议内容，请重试',
    'AI 未回傳可用的建議內容，請重試',
    'The AI did not return usable suggestion content. Please try again.',
  ],

  'system.verdict.history.createdPrefix': ['创建记录：', '創建記錄：', 'Record created: '],
  'system.verdict.history.listSeparator': ['，', '，', ', '],
  'system.verdict.history.changeSeparator': ['；', '；', '; '],
  'system.verdict.history.verdict': [
    '判定「{verdict}」',
    '判定「{verdict}」',
    'verdict "{verdict}"',
  ],
  'system.verdict.history.withReason': ['带理由', '帶理由', 'with reason'],
  'system.verdict.history.verdictChange': [
    '判定「{previous}」→「{next}」',
    '判定「{previous}」→「{next}」',
    'verdict "{previous}" → "{next}"',
  ],
  'system.verdict.history.reasonAdded': ['补充理由', '補充理由', 'reason added'],
  'system.verdict.history.reasonCleared': ['清空理由', '清空理由', 'reason cleared'],
  'system.verdict.history.reasonChanged': ['修改理由', '修改理由', 'reason changed'],
  'system.verdict.history.evidenceChanged': [
    '证据 {previous} → {next} 条',
    '證據 {previous} → {next} 條',
    'evidence items {previous} → {next}',
  ],
  'system.verdict.history.evidenceUpdated': ['更新证据', '更新證據', 'evidence updated'],
  'system.verdict.history.annotationsAdded': [
    '添加句级标注（共 {count} 处）',
    '新增句級標註（共 {count} 處）',
    'added {count} sentence annotation|added {count} sentence annotations',
  ],
  'system.verdict.history.annotationsRemoved': [
    '移除全部句级标注',
    '移除全部句級標註',
    'removed all sentence annotations',
  ],
  'system.verdict.history.annotationsChanged': [
    '句级标注 {previous} → {next} 处',
    '句級標註 {previous} → {next} 處',
    'sentence annotations {previous} → {next}',
  ],
  'system.verdict.history.updated': ['更新记录', '更新記錄', 'record updated'],

  'system.answer.claimJudgePrompt': [
    '你是严谨的引用核验员。给定问题、若干待核验句子（每条带 index）与编号证据（[n] 对应证据 index），逐句判断该句是否被其标注的引用证据支持：supported = 证据直接支持该句；partial = 部分支持或表述过强；unsupported = 证据不支持或相反。无法判断时判 unsupported，不要编造证据。只返回 JSON 对象：{"verdicts":[{"index":0,"verdict":"supported","reason":"简短理由"}]}，必须覆盖每个待核验句子。',
    '你是嚴謹的引用核驗員。給定問題、若干待核驗句子（每條帶 index）與編號證據（[n] 對應證據 index），逐句判斷該句是否被其標註的引用證據支持：supported = 證據直接支持該句；partial = 部分支持或表述過強；unsupported = 證據不支持或相反。無法判斷時判 unsupported，不要編造證據。只返回 JSON 物件：{"verdicts":[{"index":0,"verdict":"supported","reason":"簡短理由"}]}，必須涵蓋每個待核驗句子。',
    'You are a rigorous citation verifier. Given a question, several sentences to verify (each with an index), and numbered evidence ([n] corresponds to evidence index), judge sentence by sentence whether each sentence is supported by the citation evidence marked on it: supported = the evidence directly supports the sentence; partial = partial support or the wording is too strong; unsupported = the evidence does not support the sentence or contradicts it. When you cannot tell, judge unsupported and do not invent evidence. Return only a JSON object: {"verdicts":[{"index":0,"verdict":"supported","reason":"brief reason"}]}, covering every sentence to verify.',
  ],

  'system.translate.prompt': [
    '将下面的内容翻译为{language}，只输出译文，不要解释、不要添加标题：\n\n{text}',
    '將下面的內容翻譯為{language}。請嚴格遵守要求的目標語言，只輸出譯文，不要解釋、不要添加標題：\n\n{text}',
    'Translate the following content into {language}. Follow the requested target language strictly and output only the translation, without explanation or titles:\n\n{text}',
  ],
} as const satisfies MessageCatalog;
