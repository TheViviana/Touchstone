import type { MessageCatalog } from '../types';

/** 模型路由面板。 */
export const settingsRoutingMessages = {
  'settings.routing.route.chat': ['对话模型', '對話模型', 'Chat model'],
  'settings.routing.route.writing': ['写作模型', '寫作模型', 'Writing model'],
  'settings.routing.route.translate': ['翻译模型', '翻譯模型', 'Translation model'],
  'settings.routing.loadingConfig': ['正在读取配置…', '正在讀取設定…', 'Loading configuration…'],
  'settings.routing.configUnsupported': [
    '当前环境不支持读写 config.toml',
    '目前環境不支援讀寫 config.toml',
    'This environment cannot read or write config.toml',
  ],
  'settings.routing.autoSelect': ['自动选择', '自動選擇', 'Auto select'],
  'settings.routing.title': ['模型路由', '模型路由', 'Model routing'],
  'settings.routing.desc': [
    '为对话、写作、翻译分别指定模型；对话路由优先于对话页的临时选择，其余任务未配置时回退默认模型（当前默认：{fallback}）。保存后立即进入对应服务调用，无需重启。',
    '為對話、寫作、翻譯分別指定模型；對話路由優先於對話頁的臨時選擇，其餘任務未設定時回退預設模型（目前預設：{fallback}）。儲存後立即進入對應服務呼叫，無需重新啟動。',
    'Assign models for chat, writing, and translation separately; the chat route takes precedence over temporary selections on the chat page, and other tasks fall back to the default model when unset (current default: {fallback}). Saved routes take effect in the corresponding service immediately without restart.',
  ],
  'settings.routing.followDefault': [
    '跟随默认（{fallback}）',
    '跟隨預設（{fallback}）',
    'Follow default ({fallback})',
  ],
  'settings.routing.effective': ['当前生效：{model}', '目前生效：{model}', 'Effective: {model}'],
  'settings.routing.redetecting': [
    '正在刷新模型列表…',
    '正在重新整理模型列表…',
    'Refreshing model list…',
  ],
  'settings.routing.redetect': ['刷新模型列表', '重新整理模型列表', 'Refresh model list'],
  'settings.routing.saving': ['保存中…', '儲存中…', 'Saving…'],
  'settings.routing.save': ['保存路由', '儲存路由', 'Save routing'],
  'settings.routing.discoverFailed': ['模型发现失败', '模型發現失敗', 'Model discovery failed'],
  'settings.routing.noModels': [
    '未发现可选模型；仍可「跟随默认」，或先到「模型与翻译」检查服务地址与 API Key。',
    '未發現可選模型；仍可「跟隨預設」，或先到「模型與翻譯」檢查服務位址與 API Key。',
    'No models found; you can still use "Follow default", or check the service URL and API Key in "Models & translation" first.',
  ],
} as const satisfies MessageCatalog;
