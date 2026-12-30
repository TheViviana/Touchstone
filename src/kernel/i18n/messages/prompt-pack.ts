import type { MessageCatalog } from '../types';

/** promptPack.* · promptVariable.* */
export const promptPackMessages = {
  'promptPack.default.name': ['精简改写', '精簡改寫', 'Concise Rewrite'],
  'promptPack.default.description': [
    '保留原意，压缩冗词，让段落更适合直接阅读。',
    '保留原意，壓縮冗詞，讓段落更適合直接閱讀。',
    'Preserve the original meaning, cut filler words, and make paragraphs easier to read directly.',
  ],
  'promptPack.default.system': [
    '你是一名严谨的中文编辑。保留事实、数字、引用与 Markdown 结构，只改写表达。',
    '你是一名嚴謹的中文編輯。保留事實、數字、引用與 Markdown 結構，只改寫表達。',
    'You are a rigorous editor. Preserve facts, numbers, quotations, and Markdown structure, and rewrite only the expression.',
  ],
  'promptPack.default.userTemplate': [
    '写作要求：{{instruction}}\n请按上述要求改写下面的正文，只输出改写后的完整 Markdown，不要解释。\n\n{{content}}',
    '寫作要求：{{instruction}}\n請按上述要求改寫下面的正文，只輸出改寫後的完整 Markdown，不要解釋。\n\n{{content}}',
    'Writing requirements: {{instruction}}\nRewrite the text below according to the requirements above. Output only the complete rewritten Markdown, with no explanation.\n\n{{content}}',
  ],
  'promptPack.error.empty': [
    '提示词包内容为空',
    '提示詞包內容為空',
    'Prompt pack content is empty',
  ],
  'promptPack.error.indent': [
    '第 {line} 行缩进不属于任何字段',
    '第 {line} 行縮排不屬於任何欄位',
    'Line {line} is indented but does not belong to any field',
  ],
  'promptPack.error.keyLine': [
    '第 {line} 行不是合法的「键: 值」',
    '第 {line} 行不是合法的「鍵: 值」',
    'Line {line} is not a valid "key: value" pair',
  ],
  'promptPack.error.duplicate': ['字段重复：{key}', '欄位重複：{key}', 'Duplicate field: {key}'],
  'promptPack.error.unsupported': [
    '不支持的字段：{key}',
    '不支援的欄位：{key}',
    'Unsupported field: {key}',
  ],
  'promptPack.error.blockMarker': [
    '第 {line} 行块标量标记非法：{rest}',
    '第 {line} 行區塊純量標記非法：{rest}',
    'Line {line} has an invalid block scalar marker: {rest}',
  ],
  'promptPack.error.quote': [
    '第 {line} 行引号未闭合或转义非法',
    '第 {line} 行引號未閉合或轉義非法',
    'Line {line} has an unclosed quote or an invalid escape',
  ],
  'promptPack.error.missing': [
    '缺少必填字段：{key}',
    '缺少必填欄位：{key}',
    'Missing required field: {key}',
  ],
  'promptPack.error.invalidId': [
    'id 只能包含小写字母、数字与连字符，且以字母开头（最长 63 位）',
    'id 只能包含小寫字母、數字與連字號，且以字母開頭（最長 63 位）',
    'id may contain only lowercase letters, digits, and hyphens, and must start with a letter (max 63 characters)',
  ],
  'promptPack.error.version': [
    'version 必须是正整数',
    'version 必須是正整數',
    'version must be a positive integer',
  ],
  'promptPack.error.temperature': [
    'temperature 必须在 0 到 2 之间',
    'temperature 必須在 0 到 2 之間',
    'temperature must be between 0 and 2',
  ],
  'promptPack.error.unknownPlaceholder': [
    '{label} 含未知占位符：{{placeholder}}',
    '{label} 含未知佔位符：{{placeholder}}',
    '{label} contains an unknown placeholder: {{placeholder}}',
  ],
  'promptPack.error.missingContentPlaceholder': [
    'user_template 必须包含 {{content}} 占位符',
    'user_template 必須包含 {{content}} 佔位符',
    'user_template must include the {{content}} placeholder',
  ],
  'promptPack.error.systemContentPlaceholder': [
    'system 不能包含 {{content}} 占位符',
    'system 不能包含 {{content}} 佔位符',
    'system must not include the {{content}} placeholder',
  ],
  'promptPack.error.validationFailed': [
    '提示词包校验失败：{details}',
    '提示詞包校驗失敗：{details}',
    'Prompt pack validation failed: {details}',
  ],
  'promptPack.error.invalidPathId': [
    '提示词包 id 非法：{id}',
    '提示詞包 id 非法：{id}',
    'Invalid prompt pack id: {id}',
  ],
  'promptVariable.user_name.description': [
    '设置「通用与个性化」里填写的您的名字',
    '設定「通用與個人化」裡填寫的您的名字',
    'The name you entered in General & Personalization',
  ],
  'promptVariable.date.description': [
    '今天日期（YYYY-MM-DD）',
    '今天日期（YYYY-MM-DD）',
    "Today's date (YYYY-MM-DD)",
  ],
  'promptVariable.workspace.description': [
    '当前工作区路径或名称',
    '目前工作區路徑或名稱',
    'Current workspace path or name',
  ],
  'promptVariable.note_title.description': [
    '当前打开的笔记标题（无笔记时为空）',
    '目前開啟的筆記標題（無筆記時為空）',
    'Title of the currently open note (empty when no note is open)',
  ],
} as const satisfies MessageCatalog;
