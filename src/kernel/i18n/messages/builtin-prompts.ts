import type { MessageCatalog } from '../types';

/** builtinPrompt.<id>.* · 4 条内置默认提示词的三语名称、描述与正文。 */
export const builtinPromptsMessages = {
  'builtinPrompt.builtin-editor-polish.name': ['校对润色', '校對潤色', 'Proofread & Polish'],
  'builtinPrompt.builtin-editor-polish.description': [
    '修正错别字与语病',
    '修正錯別字與語病',
    'Fix typos and grammar',
  ],
  'builtinPrompt.builtin-editor-polish.content': [
    '修正错别字、标点与语病，保持原意、术语和 Markdown 结构，只输出润色后的完整正文。',
    '修正錯別字、標點與語病，保持原意、術語和 Markdown 結構，只輸出潤色後的完整正文。',
    'Fix typos, punctuation, and grammatical errors while preserving the original meaning, terminology, and Markdown structure. Output only the complete polished text.',
  ],
  'builtinPrompt.builtin-editor-condense.name': ['精简改写', '精簡改寫', 'Concise Rewrite'],
  'builtinPrompt.builtin-editor-condense.description': [
    '压缩冗余表达',
    '壓縮冗餘表達',
    'Cut redundant phrasing',
  ],
  'builtinPrompt.builtin-editor-condense.content': [
    '保留事实、数字、引用与 Markdown 结构，压缩冗余表达，只输出改写后的完整正文。',
    '保留事實、數字、引用與 Markdown 結構，壓縮冗餘表達，只輸出改寫後的完整正文。',
    'Preserve facts, numbers, citations, and Markdown structure, trim redundant phrasing, and output only the complete rewritten text.',
  ],
  'builtinPrompt.builtin-chat-cite.name': ['严谨引用', '嚴謹引用', 'Strict Citation'],
  'builtinPrompt.builtin-chat-cite.description': [
    '严格依据参考资料作答',
    '嚴格依據參考資料作答',
    'Answer strictly from reference material',
  ],
  'builtinPrompt.builtin-chat-cite.content': [
    '严格依据参考资料回答，每个关键结论标注引用编号，资料不足时明确说明未提及。',
    '嚴格依據參考資料回答，每個關鍵結論標註引用編號，資料不足時明確說明未提及。',
    'Answer strictly based on the reference material, mark a citation number for every key conclusion, and clearly state when the material does not mention something.',
  ],
  'builtinPrompt.builtin-chat-brief.name': ['要点归纳', '要點歸納', 'Key Points'],
  'builtinPrompt.builtin-chat-brief.description': [
    '先结论后要点',
    '先結論後要點',
    'Conclusion first, then key points',
  ],
  'builtinPrompt.builtin-chat-brief.content': [
    '先给一句结论，再用不超过 5 条要点归纳，保留引用编号，不编造资料外事实。',
    '先給一句結論，再用不超過 5 條要點歸納，保留引用編號，不編造資料外事實。',
    'Start with a one-sentence conclusion, then summarize in no more than 5 key points. Keep citation numbers and do not invent facts beyond the material.',
  ],
} as const satisfies MessageCatalog;
