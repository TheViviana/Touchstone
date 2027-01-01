import type { MessageCatalog } from '../types';

/** 设置窗口：导航标签 / 分组 / 提示 / 搜索关键词、搜索框、生效标记与底部说明。 */
export const settingsDialogMessages = {
  'settings.dialog.title': ['设置', '設定', 'Settings'],
  'settings.dialog.tabsAria': ['设置分区', '設定分區', 'Settings sections'],
  'settings.dialog.tab.general': ['通用', '通用', 'General'],
  'settings.dialog.tab.ai': ['模型与问答', '模型與問答', 'Models & answers'],
  'settings.dialog.tab.knowledge': ['知识与导入', '知識與匯入', 'Knowledge & import'],
  'settings.dialog.tab.media': ['图像与语音', '圖像與語音', 'Image & speech'],
  'settings.dialog.tab.assistant': ['助手与技能', '助手與技能', 'Assistant & skills'],
  'settings.dialog.tab.system': ['系统与维护', '系統與維護', 'System & maintenance'],
  'settings.dialog.searchPlaceholder': ['搜索设置', '搜尋設定', 'Search settings'],
  'settings.dialog.noMatches': ['没有匹配的设置项', '沒有符合的設定項目', 'No matching settings'],
  'settings.dialog.clearSearch': ['清空搜索', '清空搜尋', 'Clear search'],
  'settings.dialog.searchResultsAria': ['搜索结果', '搜尋結果', 'Search results'],
  'settings.dialog.searchCount': ['{count} 个匹配项', '{count} 個符合項目', '{count} matches'],
  'settings.dialog.unsaved': ['未保存更改', '未儲存變更', 'Unsaved changes'],
  'settings.dialog.leave.title': [
    '放弃未保存的更改？',
    '放棄未儲存的變更？',
    'Discard unsaved changes?',
  ],
  'settings.dialog.leave.desc': [
    '当前有尚未保存的设置草稿，关闭后将丢失。',
    '目前有尚未儲存的設定草稿，關閉後將遺失。',
    'You have unsaved settings drafts. Closing will discard them.',
  ],
  'settings.dialog.leave.stay': ['继续编辑', '繼續編輯', 'Keep editing'],
  'settings.dialog.leave.discard': ['放弃并关闭', '放棄並關閉', 'Discard and close'],
  'settings.dialog.diagnosticsUnavailable': [
    '当前环境未注入诊断服务。',
    '目前環境未注入診斷服務。',
    'The diagnostics service is not available in this environment.',
  ],

  'settings.dialog.group.personal': ['个人与界面', '個人與介面', 'Personal & interface'],
  'settings.dialog.group.connections': ['连接与服务', '連接與服務', 'Connections & services'],
  'settings.dialog.group.assistant': ['助手资料', '助手資料', 'Assistant profile'],
  'settings.dialog.group.system': ['系统与数据', '系統與資料', 'System & data'],

  'settings.dialog.effect.instant': ['即时生效', '即時生效', 'Takes effect immediately'],
  'settings.dialog.effect.save': ['需保存', '需儲存', 'Requires saving'],
  'settings.dialog.effect.restart': [
    '保存后重启生效',
    '儲存後重新啟動生效',
    'Takes effect after save and restart',
  ],
  'settings.dialog.effect.mixed': ['按项生效', '按項生效', 'Varies by setting'],
  'settings.card.badge.instant': ['即时生效', '即時生效', 'Takes effect immediately'],
  'settings.card.badge.save': ['保存后生效', '儲存後生效', 'Applies after saving'],
  'settings.card.badge.autoSave': ['改动即保存', '改動即儲存', 'Saved on change'],
  'settings.card.badge.restart': [
    '保存后重启生效',
    '儲存後重新啟動生效',
    'Save and restart required',
  ],

  'settings.key.save': ['保存 Key', '儲存 Key', 'Save key'],
  'settings.key.clear': ['清除 Key', '清除 Key', 'Clear key'],

  'settings.savebar.unsaved': ['未保存更改', '未儲存變更', 'Unsaved changes'],
  'settings.savebar.saved': ['已保存', '已儲存', 'Saved'],
  'settings.savebar.saving': ['保存中…', '儲存中…', 'Saving…'],
  'settings.savebar.save': ['保存设置', '儲存設定', 'Save settings'],
  'settings.savebar.discard': ['放弃更改', '放棄變更', 'Discard changes'],
  'settings.field.numberRange': [
    '请输入 {min}–{max} 之间的数值',
    '請輸入 {min}–{max} 之間的數值',
    'Enter a number between {min} and {max}',
  ],

  'settings.dialog.page.language.label': ['语言与个人资料', '語言與個人資料', 'Language & profile'],
  'settings.dialog.page.language.hint': [
    '界面语言、名字与问候语',
    '介面語言、名字與問候語',
    'Interface language, name, greeting',
  ],
  'settings.dialog.page.language.keywords': [
    '通用 语言 界面语言 个人资料 名字 您的名字 问候语 locale language interface profile name greeting',
    '通用 語言 介面語言 個人資料 名字 您的名字 問候語 locale language interface profile name greeting',
    'language locale interface profile name greeting 语言 界面语言 个人资料 名字 问候语',
  ],

  'settings.dialog.page.appearance.label': ['外观与配色', '外觀與配色', 'Appearance & colors'],
  'settings.dialog.page.appearance.hint': [
    '主题、主色与辅助色',
    '主題、主色與輔助色',
    'Theme, accent, and colors',
  ],
  'settings.dialog.page.appearance.keywords': [
    '主题 颜色 主色 辅助色 材质 浅色 深色 theme color accent secondary material light dark appearance',
    '主題 顏色 主色 輔助色 材質 淺色 深色 theme color accent secondary material light dark appearance',
    'theme color accent secondary material light dark appearance window 主题 颜色 主色 辅助色 材质 浅色 深色',
  ],

  'settings.dialog.page.editor.label': ['笔记与阅读', '筆記與閱讀', 'Notes & reading'],
  'settings.dialog.page.editor.hint': [
    '默认视图、字号与行号',
    '預設檢視、字號與行號',
    'Views, font, line numbers',
  ],
  'settings.dialog.page.editor.keywords': [
    '笔记 编辑 阅读 分栏 字号 行高 行号 栏宽 notes editor reading font size line height line numbers column width',
    '筆記 編輯 閱讀 分欄 字號 行高 行號 欄寬 notes editor reading font size line height line numbers column width',
    'notes editor reading font size line height line numbers column width 笔记 编辑 阅读 分栏 字号 行高 行号 栏宽',
  ],

  'settings.dialog.page.models.label': ['模型服务', '模型服務', 'Model service'],
  'settings.dialog.page.models.hint': [
    '提供商、模型与 API Key',
    '提供商、模型與 API Key',
    'Provider, model, and API key',
  ],
  'settings.dialog.page.models.keywords': [
    '模型 omlx api key 服务 提供商 provider model service base url endpoint',
    '模型 omlx api key 服務 提供商 provider model service base url endpoint',
    'model service provider api key omlx base url endpoint 模型 服务 提供商',
  ],

  'settings.dialog.page.tasks.label': [
    '任务模型与翻译',
    '任務模型與翻譯',
    'Task models & translation',
  ],
  'settings.dialog.page.tasks.hint': [
    '对话、写作、翻译模型与目标语言',
    '對話、寫作、翻譯模型與目標語言',
    'Models per task and target language',
  ],
  'settings.dialog.page.tasks.keywords': [
    '路由 模型 对话 写作 翻译 目标语言 routing route chat writing translation target language',
    '路由 模型 對話 寫作 翻譯 目標語言 routing route chat writing translation target language',
    'routing route model chat writing translation target language 路由 模型 对话 写作 翻译 目标语言',
  ],

  'settings.dialog.page.chat.label': ['回答与生成', '回答與生成', 'Answers & generation'],
  'settings.dialog.page.chat.hint': [
    '回答模式、温度、长度与召回',
    '回答模式、溫度、長度與召回',
    'Answer mode, temperature, length, recall',
  ],
  'settings.dialog.page.chat.keywords': [
    '回答 生成 对话模式 温度 tokens topk 相似度 历史 上下文 answer generation chat mode temperature max tokens topk similarity history context',
    '回答 生成 對話模式 溫度 tokens topk 相似度 歷史 上下文 answer generation chat mode temperature max tokens topk similarity history context',
    'answer generation chat mode temperature max tokens topk similarity history context 回答 生成 对话模式 温度 相似度 历史 上下文',
  ],

  'settings.dialog.page.rag.label': ['知识库与检索', '知識庫與檢索', 'Knowledge & retrieval'],
  'settings.dialog.page.rag.hint': [
    '检索引擎、召回与索引维护',
    '檢索引擎、召回與索引維護',
    'Engine, recall, index maintenance',
  ],
  'settings.dialog.page.rag.keywords': [
    '知识库 rag rag2 桥 检索 召回 索引 重载 重建 anythingllm knowledge base bridge retrieval recall index reload rebuild',
    '知識庫 rag rag2 橋 檢索 召回 索引 重載 重建 anythingllm knowledge base bridge retrieval recall index reload rebuild',
    'knowledge base rag rag2 bridge retrieval recall index reload rebuild anythingllm 知识库 桥 检索 召回 索引 重载 重建',
  ],

  'settings.dialog.page.import.label': [
    '文档导入与解析',
    '文件匯入與解析',
    'Document import & parsing',
  ],
  'settings.dialog.page.import.hint': [
    'PDF 引擎与 MinerU',
    'PDF 引擎與 MinerU',
    'PDF engine and MinerU',
  ],
  'settings.dialog.page.import.keywords': [
    '导入 解析 pdf mineru 官方 api 档位 ocr 大文件 import parsing engine large file official tier',
    '匯入 解析 pdf mineru 官方 api 檔位 ocr 大檔案 import parsing engine large file official tier',
    'import parsing parse pdf mineru engine large file official tier ocr api 导入 解析 官方 档位 大文件',
  ],

  'settings.dialog.page.image.label': ['图像生成', '圖像生成', 'Image generation'],
  'settings.dialog.page.image.hint': [
    '服务地址、模型发现与默认参数',
    '服務位址、模型發現與預設參數',
    'Service, models, defaults',
  ],
  'settings.dialog.page.image.keywords': [
    '图像 图片 生成 配图 image dall-e flux 模型 尺寸 比例 generation picture size ratio',
    '圖像 圖片 生成 配圖 image dall-e flux 模型 尺寸 比例 generation picture size ratio',
    'image generation picture size ratio dall-e flux 图像 图片 生成 配图 模型 尺寸 比例',
  ],

  'settings.dialog.page.speech.label': ['语音', '語音', 'Speech'],
  'settings.dialog.page.speech.hint': [
    '朗读合成与语音输入',
    '朗讀合成與語音輸入',
    'Read aloud and voice input',
  ],
  'settings.dialog.page.speech.keywords': [
    '语音 朗读 tts speech 音色 语速 试听 合成 转写 录音 麦克风 stt 语音输入 voice read aloud timbre speed preview synthesis transcription recording microphone input',
    '語音 朗讀 tts speech 音色 語速 試聽 合成 轉寫 錄音 麥克風 stt 語音輸入 voice read aloud timbre speed preview synthesis transcription recording microphone input',
    'speech voice read aloud tts timbre speed preview synthesis transcription recording microphone stt input 语音 朗读 音色 语速 试听 合成 转写 录音 麦克风',
  ],

  'settings.dialog.page.prompts.label': ['提示词与回忆', '提示詞與回憶', 'Prompts & memory'],
  'settings.dialog.page.prompts.hint': [
    '提示词、回忆与系统提示词',
    '提示詞、回憶與系統提示詞',
    'Prompts, memory, system prompt',
  ],
  'settings.dialog.page.prompts.keywords': [
    '提示词 长期提示词 内置提示词 回忆 导入 md 编辑 问答 资料库 系统提示词 拒答 prompt prompts memory recall built-in edit q&a library system refusal',
    '提示詞 長期提示詞 內建提示詞 回憶 匯入 md 編輯 問答 資料庫 系統提示詞 拒答 prompt prompts memory recall built-in edit q&a library system refusal',
    'prompt prompts memory recall built-in edit q&a library md system refusal 提示词 长期提示词 内置提示词 回忆 导入 编辑 问答 资料库 系统提示词 拒答',
  ],

  'settings.dialog.page.skills.label': ['技能库', '技能庫', 'Skills'],
  'settings.dialog.page.skills.hint': [
    '导入、添加与全局启用技能',
    '匯入、新增與全域啟用技能',
    'Import, add, enable skills',
  ],
  'settings.dialog.page.skills.keywords': [
    'skill 技能 导入 添加 全局 通用 选择 skills add global general select enable import',
    'skill 技能 匯入 新增 全域 通用 選擇 skills add global general select enable import',
    'skill skills add global general select enable import 技能 导入 添加 全局 通用 选择',
  ],

  'settings.dialog.page.diagnostics.label': [
    '诊断与维护',
    '診斷與維護',
    'Diagnostics & maintenance',
  ],
  'settings.dialog.page.diagnostics.hint': [
    '服务健康、更新与数据备份',
    '服務健康、更新與資料備份',
    'Health, updates, data backups',
  ],
  'settings.dialog.page.diagnostics.keywords': [
    '诊断 健康 状态 服务 索引 重建 数据库 模块 日志 工作区 备份 更新 回收站 引导 diagnostics health status service index rebuild database module logs workspace backup update trash onboarding error maintenance',
    '診斷 健康 狀態 服務 索引 重建 資料庫 模組 日誌 工作區 備份 更新 回收站 引導 diagnostics health status service index rebuild database module logs workspace backup update trash onboarding error maintenance',
    'diagnostics health status service index rebuild database module logs workspace backup update trash onboarding error maintenance 诊断 健康 状态 服务 索引 重建 数据库 模块 日志 工作区 备份 更新 回收站 引导',
  ],
} as const satisfies MessageCatalog;
