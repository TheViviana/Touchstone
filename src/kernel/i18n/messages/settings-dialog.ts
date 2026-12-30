import type { MessageCatalog } from '../types';

/** 设置窗口：导航标签 / 分组 / 提示 / 搜索关键词、搜索框与底部说明。 */
export const settingsDialogMessages = {
  'settings.dialog.title': ['设置', '設定', 'Settings'],
  'settings.dialog.navGroupAria': ['设置分组', '設定分組', 'Settings groups'],
  'settings.dialog.searchPlaceholder': ['搜索设置', '搜尋設定', 'Search settings'],
  'settings.dialog.noMatches': ['没有匹配的设置项', '沒有符合的設定項目', 'No matching settings'],
  'settings.dialog.diagnosticsUnavailable': [
    '当前环境未注入诊断服务。',
    '目前環境未注入診斷服務。',
    'The diagnostics service is not available in this environment.',
  ],
  'settings.dialog.footer': [
    '界面偏好即时生效；模型服务地址、默认模型与模型路由保存后即时生效，解析引擎等其余项重启后生效。',
    '介面偏好即時生效；模型服務位址、預設模型與模型路由儲存後即時生效，解析引擎等其餘項目重新啟動後生效。',
    'Interface preferences take effect immediately. Model service URLs, default models, and model routing take effect immediately after saving; other items such as the parsing engine take effect after restart.',
  ],

  'settings.dialog.group.workspace': ['工作台', '工作台', 'Workspace'],
  'settings.dialog.group.connections': ['连接与模型', '連接與模型', 'Connections & models'],
  'settings.dialog.group.assistant': ['助手资料', '助手資料', 'Assistant profile'],
  'settings.dialog.group.system': ['系统', '系統', 'System'],

  'settings.dialog.page.general.label': [
    '通用与个性化',
    '通用與個人化',
    'General & personalization',
  ],
  'settings.dialog.page.general.hint': [
    '名字、问候语与对话历史',
    '名字、問候語與對話歷史',
    'Name, greeting, and chat history',
  ],
  'settings.dialog.page.general.keywords': [
    '通用 个人资料 名字 您的名字 问候语 对话历史 清空 anythingllm general profile name greeting chat history clear language locale interface',
    '通用 個人資料 名字 您的名字 問候語 對話歷史 清空 anythingllm general profile name greeting chat history clear language locale interface',
    'general profile name greeting chat history clear anythingllm language locale interface 通用 个人资料 名字 问候语 对话历史 清空',
  ],

  'settings.dialog.page.appearance.label': ['外观与窗口', '外觀與視窗', 'Appearance & window'],
  'settings.dialog.page.appearance.hint': [
    '主题、主色与辅助色',
    '主題、主色與輔助色',
    'Theme, accent, and secondary colors',
  ],
  'settings.dialog.page.appearance.keywords': [
    '主题 颜色 主色 辅助色 材质 浅色 深色 theme color accent secondary material light dark appearance window',
    '主題 顏色 主色 輔助色 材質 淺色 深色 theme color accent secondary material light dark appearance window',
    'theme color accent secondary material light dark appearance window 主题 颜色 主色 辅助色 材质 浅色 深色',
  ],

  'settings.dialog.page.editor.label': ['笔记与编辑', '筆記與編輯', 'Notes & editing'],
  'settings.dialog.page.editor.hint': [
    '默认视图、字号与行号',
    '預設檢視、字號與行號',
    'Default view, font size, and line numbers',
  ],
  'settings.dialog.page.editor.keywords': [
    '笔记 编辑 阅读 分栏 字号 行高 行号 栏宽 notes editor reading font size line height line numbers column width',
    '筆記 編輯 閱讀 分欄 字號 行高 行號 欄寬 notes editor reading font size line height line numbers column width',
    'notes editor reading font size line height line numbers column width 笔记 编辑 阅读 分栏 字号 行高 行号 栏宽',
  ],

  'settings.dialog.page.models.label': ['模型与翻译', '模型與翻譯', 'Models & translation'],
  'settings.dialog.page.models.hint': [
    '提供商、模型与翻译',
    '提供商、模型與翻譯',
    'Providers, models, and translation',
  ],
  'settings.dialog.page.models.keywords': [
    '模型 omlx api key 翻译 目标语言 服务 model models provider translation translate target language service',
    '模型 omlx api key 翻譯 目標語言 服務 model models provider translation translate target language service',
    'model models provider translation translate target language service omlx api key 模型 翻译 目标语言 服务',
  ],

  'settings.dialog.page.image.label': ['图像生成', '圖像生成', 'Image generation'],
  'settings.dialog.page.image.hint': [
    '服务地址、模型发现与默认参数',
    '服務位址、模型發現與預設參數',
    'Service URL, model discovery, and defaults',
  ],
  'settings.dialog.page.image.keywords': [
    '图像 图片 生成 配图 image dall-e flux 模型 尺寸 比例 generation picture size ratio',
    '圖像 圖片 生成 配圖 image dall-e flux 模型 尺寸 比例 generation picture size ratio',
    'image generation picture size ratio dall-e flux 图像 图片 生成 配图 模型 尺寸 比例',
  ],

  'settings.dialog.page.speech.label': ['语音', '語音', 'Speech'],
  'settings.dialog.page.speech.hint': [
    '朗读合成服务、音色与试听',
    '朗讀合成服務、音色與試聽',
    'Speech synthesis service, voices, and preview',
  ],
  'settings.dialog.page.speech.keywords': [
    '语音 朗读 tts speech 音色 语速 试听 合成 转写 录音 麦克风 stt 语音输入 voice read aloud timbre speed preview synthesis transcription recording microphone input',
    '語音 朗讀 tts speech 音色 語速 試聽 合成 轉寫 錄音 麥克風 stt 語音輸入 voice read aloud timbre speed preview synthesis transcription recording microphone input',
    'speech voice read aloud tts timbre speed preview synthesis transcription recording microphone stt input 语音 朗读 音色 语速 试听 合成 转写 录音 麦克风',
  ],

  'settings.dialog.page.routing.label': ['模型路由', '模型路由', 'Model routing'],
  'settings.dialog.page.routing.hint': [
    '对话、写作、翻译分别选模型',
    '對話、寫作、翻譯分別選模型',
    'Choose models for chat, writing, and translation',
  ],
  'settings.dialog.page.routing.keywords': [
    '路由 模型 对话 写作 翻译 route 生效 routing chat writing translation model effective',
    '路由 模型 對話 寫作 翻譯 route 生效 routing chat writing translation model effective',
    'routing route model chat writing translation effective 路由 模型 对话 写作 翻译 生效',
  ],

  'settings.dialog.page.rag.label': ['知识库与 RAG', '知識庫與 RAG', 'Knowledge base & RAG'],
  'settings.dialog.page.rag.hint': [
    '连接、召回与索引维护',
    '連線、召回與索引維護',
    'Connection, retrieval, and index maintenance',
  ],
  'settings.dialog.page.rag.keywords': [
    '知识库 rag rag2 桥 检索 召回 索引 重载 重建 anythingllm knowledge base bridge retrieval recall index reload rebuild',
    '知識庫 rag rag2 橋 檢索 召回 索引 重載 重建 anythingllm knowledge base bridge retrieval recall index reload rebuild',
    'knowledge base rag rag2 bridge retrieval recall index reload rebuild anythingllm 知识库 桥 检索 召回 索引 重载 重建',
  ],

  'settings.dialog.page.import.label': ['导入与解析', '匯入與解析', 'Import & parsing'],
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

  'settings.dialog.page.prompts.label': ['提示词与回忆', '提示詞與回憶', 'Prompts & memory'],
  'settings.dialog.page.prompts.hint': [
    '两套界面的长期提示词与回忆',
    '兩套介面的長期提示詞與回憶',
    'Long-term prompts and memory for both interfaces',
  ],
  'settings.dialog.page.prompts.keywords': [
    '提示词 长期提示词 内置提示词 回忆 导入 md 编辑 问答 资料库 prompt prompts memory recall built-in edit q&a library',
    '提示詞 長期提示詞 內建提示詞 回憶 匯入 md 編輯 問答 資料庫 prompt prompts memory recall built-in edit q&a library',
    'prompt prompts memory recall built-in edit q&a library md 提示词 长期提示词 内置提示词 回忆 导入 编辑 问答 资料库',
  ],

  'settings.dialog.page.skills.label': ['技能库', '技能庫', 'Skills'],
  'settings.dialog.page.skills.hint': [
    '导入、添加与全局启用技能',
    '匯入、新增與全域啟用技能',
    'Import, add, and globally enable skills',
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
    '服务健康、索引与数据库',
    '服務健康、索引與資料庫',
    'Service health, index, and database',
  ],
  'settings.dialog.page.diagnostics.keywords': [
    '诊断 健康 状态 服务 索引 重建 数据库 模块 日志 工作区 diagnostics health status service index rebuild database module logs workspace error maintenance',
    '診斷 健康 狀態 服務 索引 重建 資料庫 模組 日誌 工作區 diagnostics health status service index rebuild database module logs workspace error maintenance',
    'diagnostics health status service index rebuild database module logs workspace error maintenance 诊断 健康 状态 服务 索引 重建 数据库 模块 日志 工作区',
  ],
} as const satisfies MessageCatalog;
