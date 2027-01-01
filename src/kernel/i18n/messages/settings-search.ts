import type { MessageCatalog } from '../types';

/** 设置项级搜索：每个分区的显示名与同义词关键词（三语一致结构）。 */
export const settingsSearchMessages = {
  'settings.search.languageLocale.label': ['界面语言', '介面語言', 'Interface language'],
  'settings.search.languageLocale.keywords': [
    '语言 界面语言 简体 繁体 英文 中文 locale language interface simplified traditional english',
    '語言 介面語言 簡體 繁體 英文 中文 locale language interface simplified traditional english',
    'language locale interface simplified traditional english 语言 界面语言 简体 繁体 英文',
  ],
  'settings.search.languageProfile.label': ['名字与问候语', '名字與問候語', 'Name & greeting'],
  'settings.search.languageProfile.keywords': [
    '名字 昵称 问候语 问候 个人资料 预览 profile name greeting preview',
    '名字 暱稱 問候語 問候 個人資料 預覽 profile name greeting preview',
    'name greeting profile preview 名字 昵称 问候语 个人资料 预览',
  ],
  'settings.search.appearanceTheme.label': ['主题模式', '主題模式', 'Theme mode'],
  'settings.search.appearanceTheme.keywords': [
    '主题 浅色 深色 跟随系统 theme light dark system appearance',
    '主題 淺色 深色 跟隨系統 theme light dark system appearance',
    'theme light dark system appearance 主题 浅色 深色 跟随系统',
  ],
  'settings.search.appearanceAccent.label': ['主色', '主色', 'Accent color'],
  'settings.search.appearanceAccent.keywords': [
    '主色 强调色 橙色 颜色 accent primary color orange',
    '主色 強調色 橙色 顏色 accent primary color orange',
    'accent primary color orange 主色 强调色 颜色',
  ],
  'settings.search.appearanceSecondary.label': ['辅助色', '輔助色', 'Secondary color'],
  'settings.search.appearanceSecondary.keywords': [
    '辅助色 第二颜色 配色 secondary color palette',
    '輔助色 第二顏色 配色 secondary color palette',
    'secondary color palette 辅助色 配色',
  ],
  'settings.search.appearanceMaterial.label': ['材质效果', '材質效果', 'Material effect'],
  'settings.search.appearanceMaterial.keywords': [
    '材质 玻璃 液态玻璃 磨砂 material glass blur',
    '材質 玻璃 液態玻璃 磨砂 material glass blur',
    'material glass blur 材质 玻璃 液态玻璃 磨砂',
  ],
  'settings.search.editorView.label': ['默认视图', '預設檢視', 'Default view'],
  'settings.search.editorView.keywords': [
    '默认视图 编辑 分栏 阅读 视图 default view edit split read',
    '預設檢視 編輯 分欄 閱讀 檢視 default view edit split read',
    'default view edit split read 默认视图 编辑 分栏 阅读',
  ],
  'settings.search.editorTypography.label': [
    '字号与行号',
    '字號與行號',
    'Typography & line numbers',
  ],
  'settings.search.editorTypography.keywords': [
    '字号 行高 行号 行宽 栏宽 字体 typography font size line height line numbers width',
    '字號 行高 行號 行寬 欄寬 字體 typography font size line height line numbers width',
    'typography font size line height line numbers width 字号 行高 行号 行宽 栏宽',
  ],
  'settings.search.modelsProvider.label': ['提供商与模型', '提供商與模型', 'Provider & model'],
  'settings.search.modelsProvider.keywords': [
    '提供商 模型 服务地址 接口 发现 provider model base url endpoint omlx ollama openai deepseek',
    '提供商 模型 服務位址 介面 發現 provider model base url endpoint omlx ollama openai deepseek',
    'provider model base url endpoint omlx ollama openai deepseek 提供商 模型 服务地址 发现',
  ],
  'settings.search.modelsKey.label': ['API Key 与凭据', 'API Key 與憑證', 'API key & credentials'],
  'settings.search.modelsKey.keywords': [
    'api key 密钥 凭据 清除 保存 key credential secret clear save token',
    'api key 密鑰 憑證 清除 儲存 key credential secret clear save token',
    'api key key credential secret clear save token 密钥 凭据 清除 保存',
  ],
  'settings.search.tasksRouting.label': ['任务模型路由', '任務模型路由', 'Task model routing'],
  'settings.search.tasksRouting.keywords': [
    '路由 任务 对话 写作 翻译 模型 routing route chat writing translate model',
    '路由 任務 對話 寫作 翻譯 模型 routing route chat writing translate model',
    'routing route chat writing translate model 路由 任务 对话 写作 翻译',
  ],
  'settings.search.tasksTranslate.label': [
    '翻译方式与目标语言',
    '翻譯方式與目標語言',
    'Translation mode & target language',
  ],
  'settings.search.tasksTranslate.keywords': [
    '翻译 目标语言 ai 联网 translate target language online',
    '翻譯 目標語言 ai 聯網 translate target language online',
    'translate translation target language online ai 翻译 目标语言 联网',
  ],
  'settings.search.chatPrefs.label': [
    '回答模式与生成参数',
    '回答模式與生成參數',
    'Answer mode & generation',
  ],
  'settings.search.chatPrefs.keywords': [
    '回答 对话模式 温度 最大输出 tokens 召回 topk 相似度 answer chat mode temperature max tokens topk similarity threshold',
    '回答 對話模式 溫度 最大輸出 tokens 召回 topk 相似度 answer chat mode temperature max tokens topk similarity threshold',
    'answer chat mode temperature max tokens topk similarity threshold 回答 温度 召回 相似度',
  ],
  'settings.search.chatAdvanced.label': [
    '高级回答参数',
    '進階回答參數',
    'Advanced answer settings',
  ],
  'settings.search.chatAdvanced.keywords': [
    '高级 历史消息 字符 上下文 轮数 advanced history characters context turns',
    '進階 歷史訊息 字元 上下文 輪數 advanced history characters context turns',
    'advanced history characters context turns 高级 历史消息 字符 上下文 轮数',
  ],
  'settings.search.ragEngine.label': ['检索引擎与连接', '檢索引擎與連線', 'Engine & connection'],
  'settings.search.ragEngine.keywords': [
    '检索引擎 连接 外部桥 python 关闭检索 engine connection bridge external python off',
    '檢索引擎 連線 外部橋 python 關閉檢索 engine connection bridge external python off',
    'engine connection bridge external python off 检索引擎 连接 外部桥 关闭检索',
  ],
  'settings.search.ragParams.label': ['高级索引参数', '進階索引參數', 'Advanced index parameters'],
  'settings.search.ragParams.keywords': [
    '高级 索引 嵌入模型 切块 分块 重叠 重排 上下文 隐私 工具 chunk embed rerank overlap privacy tools',
    '進階 索引 嵌入模型 切塊 分塊 重疊 重排 上下文 隱私 工具 chunk embed rerank overlap privacy tools',
    'chunk embed rerank overlap privacy tools 高级 索引 嵌入模型 切块 分块 重排 隐私',
  ],
  'settings.search.ragStatus.label': [
    '索引状态与维护',
    '索引狀態與維護',
    'Index status & maintenance',
  ],
  'settings.search.ragStatus.keywords': [
    '索引 状态 测试连接 重载 重建 index status test connection reload rebuild',
    '索引 狀態 測試連線 重載 重建 index status test connection reload rebuild',
    'index status test connection reload rebuild 索引 状态 测试连接 重载 重建',
  ],
  'settings.search.ragPrefs.label': [
    '知识库默认召回与标签',
    '知識庫預設召回與標籤',
    'Knowledge defaults',
  ],
  'settings.search.ragPrefs.keywords': [
    '默认召回 召回条数 目录标签 知识库展示 default recall topk directory tag',
    '預設召回 召回條數 目錄標籤 知識庫顯示 default recall topk directory tag',
    'default recall topk directory tag 默认召回 召回条数 目录标签',
  ],
  'settings.search.importParsing.label': [
    'PDF 引擎与 MinerU 解析',
    'PDF 引擎與 MinerU 解析',
    'PDF engine & MinerU',
  ],
  'settings.search.importParsing.keywords': [
    'pdf 引擎 解析 档位 ocr mineru 路径 parse engine tier local',
    'pdf 引擎 解析 檔位 ocr mineru 路徑 parse engine tier local',
    'pdf engine parse tier ocr mineru local 解析 档位 路径',
  ],
  'settings.search.importOfficial.label': [
    '官方 MinerU API 与上传授权',
    '官方 MinerU API 與上傳授權',
    'Official MinerU API & upload consent',
  ],
  'settings.search.importOfficial.keywords': [
    '官方 api key 上传 授权 云端 official upload consent cloud',
    '官方 api key 上傳 授權 雲端 official upload consent cloud',
    'official api key upload consent cloud 官方 上传 授权 云端',
  ],
  'settings.search.imageService.label': [
    '图像生成服务与参数',
    '圖像生成服務與參數',
    'Image service & defaults',
  ],
  'settings.search.imageService.keywords': [
    '图像 图片 生成 服务 模型 尺寸 数量 超时 image picture generation model size count timeout',
    '圖像 圖片 生成 服務 模型 尺寸 數量 逾時 image picture generation model size count timeout',
    'image picture generation model size count timeout 图像 图片 生成 服务 模型 尺寸 数量 超时',
  ],
  'settings.search.imageKey.label': [
    '图像 API Key 与凭据',
    '圖像 API Key 與憑證',
    'Image API key & credentials',
  ],
  'settings.search.imageKey.keywords': [
    '图像 api key 密钥 凭据 image key credential secret token',
    '圖像 api key 金鑰 憑證 image key credential secret token',
    'image api key credential secret token 图像 密钥 凭据',
  ],
  'settings.search.speechTts.label': [
    '朗读合成服务与音色',
    '朗讀合成服務與音色',
    'Read-aloud & voices',
  ],
  'settings.search.speechTts.keywords': [
    '朗读 语音合成 音色 语速 格式 试听 tts voice speed format preview',
    '朗讀 語音合成 音色 語速 格式 試聽 tts voice speed format preview',
    'tts read aloud voice speed format preview 朗读 语音合成 音色 语速 试听',
  ],
  'settings.search.speechTtsKey.label': [
    '语音合成 API Key 与凭据',
    '語音合成 API Key 與憑證',
    'Speech synthesis API key & credentials',
  ],
  'settings.search.speechTtsKey.keywords': [
    '朗读 语音合成 api key 密钥 凭据 tts key credential secret token',
    '朗讀 語音合成 api key 金鑰 憑證 tts key credential secret token',
    'tts api key credential secret token 朗读 语音合成 密钥 凭据',
  ],
  'settings.search.speechStt.label': [
    '语音输入与转写',
    '語音輸入與轉寫',
    'Voice input & transcription',
  ],
  'settings.search.speechStt.keywords': [
    '语音输入 转写 录音 麦克风 stt transcription recording microphone voice input',
    '語音輸入 轉寫 錄音 麥克風 stt transcription recording microphone voice input',
    'stt transcription recording microphone voice input 语音输入 转写 录音 麦克风',
  ],
  'settings.search.speechSttKey.label': [
    '语音转写 API Key 与凭据',
    '語音轉寫 API Key 與憑證',
    'Transcription API key & credentials',
  ],
  'settings.search.speechSttKey.keywords': [
    '语音输入 转写 api key 密钥 凭据 stt key credential secret token',
    '語音輸入 轉寫 api key 金鑰 憑證 stt key credential secret token',
    'stt api key credential secret token 语音输入 转写 密钥 凭据',
  ],
  'settings.search.promptsLibrary.label': ['长期提示词库', '長期提示詞庫', 'Prompt library'],
  'settings.search.promptsLibrary.keywords': [
    '提示词 长期 内置 导入 编辑 资料库 prompt prompts library import edit',
    '提示詞 長期 內建 匯入 編輯 資料庫 prompt prompts library import edit',
    'prompt prompts library import edit 提示词 长期 内置 导入 编辑',
  ],
  'settings.search.promptsMemory.label': ['回忆收集', '回憶收集', 'Memory collection'],
  'settings.search.promptsMemory.keywords': [
    '回忆 长期记忆 收集 删除 memory recall collect',
    '回憶 長期記憶 收集 刪除 memory recall collect',
    'memory recall collect 回忆 长期记忆 收集',
  ],
  'settings.search.promptsSystem.label': [
    '系统提示词与变量',
    '系統提示詞與變數',
    'System prompts & variables',
  ],
  'settings.search.promptsSystem.keywords': [
    '系统提示词 query 提示词 拒答 文案 变量 预览 system prompt query refusal variables preview',
    '系統提示詞 query 提示詞 拒答 文案 變數 預覽 system prompt query refusal variables preview',
    'system prompt query refusal variables preview 系统提示词 拒答 文案 变量 预览',
  ],
  'settings.search.skills.label': ['技能库', '技能庫', 'Skills'],
  'settings.search.skills.keywords': [
    '技能 导入 添加 编辑 删除 全局 skill skills import add edit delete',
    '技能 匯入 新增 編輯 刪除 全域 skill skills import add edit delete',
    'skill skills import add edit delete 技能 导入 添加 编辑 删除',
  ],
  'settings.search.diagnosticsHealth.label': [
    '系统状态与服务健康',
    '系統狀態與服務健康',
    'System status & health',
  ],
  'settings.search.diagnosticsHealth.keywords': [
    '健康 状态 服务 诊断 体检 工作区 日志 模块 错误 health status service diagnostics snapshot logs modules error',
    '健康 狀態 服務 診斷 體檢 工作區 日誌 模組 錯誤 health status service diagnostics snapshot logs modules error',
    'health status service diagnostics snapshot logs modules error 健康 状态 服务 诊断 工作区 日志 模块 错误',
  ],
  'settings.search.diagnosticsActions.label': [
    '诊断与修复操作',
    '診斷與修復操作',
    'Diagnostics & repair actions',
  ],
  'settings.search.diagnosticsActions.keywords': [
    '重建 数据库 完整性 导出 诊断 修复 rebuild database integrity export diagnostics repair',
    '重建 資料庫 完整性 匯出 診斷 修復 rebuild database integrity export diagnostics repair',
    'rebuild database integrity export diagnostics repair 重建 数据库 完整性 导出 诊断 修复',
  ],
  'settings.search.diagnosticsUpdate.label': ['应用更新', '應用程式更新', 'App updates'],
  'settings.search.diagnosticsUpdate.keywords': [
    '更新 版本 升级 回滚 update version upgrade rollback',
    '更新 版本 升級 回滾 update version upgrade rollback',
    'update version upgrade rollback 更新 版本 升级 回滚',
  ],
  'settings.search.diagnosticsBackups.label': [
    '数据库备份与恢复',
    '資料庫備份與恢復',
    'Database backups',
  ],
  'settings.search.diagnosticsBackups.keywords': [
    '数据库 备份 恢复 损坏 backup restore database corrupt',
    '資料庫 備份 恢復 損壞 backup restore database corrupt',
    'database backup restore corrupt 数据库 备份 恢复 损坏',
  ],
  'settings.search.diagnosticsTrash.label': [
    '回收站与版本恢复',
    '回收站與版本恢復',
    'Trash & version restore',
  ],
  'settings.search.diagnosticsTrash.keywords': [
    '回收站 删除 恢复 上一版本 trash restore delete version',
    '回收站 刪除 恢復 上一版本 trash restore delete version',
    'trash restore delete version 回收站 删除 恢复 上一版本',
  ],
  'settings.search.diagnosticsMaintenance.label': [
    '对话历史与首次引导',
    '對話歷史與首次引導',
    'Chat history & onboarding',
  ],
  'settings.search.diagnosticsMaintenance.keywords': [
    '清空对话 历史 首次引导 引导 重置 onboarding clear chats history guide',
    '清空對話 歷史 首次引導 引導 重設 onboarding clear chats history guide',
    'onboarding clear chats history guide 清空对话 历史 首次引导 引导',
  ],
} as const satisfies MessageCatalog;
