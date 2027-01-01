import type { MessageCatalog } from '../types';

/** 设置 → 通用与个性化（含界面语言卡）。 */
export const settingsGeneralMessages = {
  'settings.general.languageTitle': ['界面语言', '介面語言', 'Interface language'],
  'settings.general.languageDesc': [
    '界面与 AI 输出使用的语言；不改写已有笔记与提示词。',
    '介面與 AI 輸出使用的語言；不改寫既有筆記與提示詞。',
    'Language for the interface and AI output; existing notes and prompts are not rewritten.',
  ],
  'settings.general.languageGroup': ['界面语言', '介面語言', 'Interface language'],
  'settings.general.profileTitle': [
    '您的名字与问候语',
    '您的名字與問候語',
    'Your name and greeting',
  ],
  'settings.general.profileDesc': [
    '用于工作台与对话空态的个性化问候；留空则不显示称呼。',
    '用於工作台與對話空態的個人化問候；留空則不顯示稱呼。',
    'Personalized greeting for the workspace and empty chat; leave empty to omit the name.',
  ],
  'settings.general.nameLabel': ['您的名字', '您的名字', 'Your name'],
  'settings.general.namePlaceholder': ['例如：TheViviana', '例如：TheViviana', 'e.g. TheViviana'],
  'settings.general.greetingLabel': [
    '问候语（支持 {{name}} 占位符）',
    '問候語（支援 {{name}} 佔位符）',
    'Greeting (supports {{name}} placeholder)',
  ],
  'settings.general.greetingPlaceholder': [
    '例如：{{name}}，欢迎回来',
    '例如：{{name}}，歡迎回來',
    'e.g. Hello, {{name}}!',
  ],
  'settings.general.greetingAriaLabel': ['问候语', '問候語', 'Greeting'],
  'settings.general.greetingPreview': ['问候预览', '問候預覽', 'Greeting preview'],
  'settings.general.saveProfile': ['保存个人资料', '儲存個人資料', 'Save profile'],
  'settings.general.reset': ['放弃修改', '放棄修改', 'Discard changes'],
  'settings.general.savedMessage': [
    '已保存，名字与问候语会立即显示在工作台与对话空态。',
    '已儲存，名字與問候語會立即顯示在工作台與對話空態。',
    'Saved. Your name and greeting will appear immediately in the workspace and empty chat state.',
  ],
  'settings.general.maintenanceTitle': ['数据维护', '資料維護', 'Data maintenance'],
  'settings.general.maintenanceDesc': [
    '清空对话历史与重新打开首次引导；操作立即生效，不会影响笔记与知识库。',
    '清空對話歷史與重新開啟首次引導；操作立即生效，不會影響筆記與知識庫。',
    'Clear chat history or restart onboarding; actions take effect immediately and do not affect notes or the knowledge base.',
  ],
  'settings.general.chatsTitle': ['对话历史记录', '對話歷史記錄', 'Chat history'],
  'settings.general.chatsDesc': [
    '对话会话保存在本次运行内；清空会移除全部会话与分组，不影响笔记、提示词、回忆与知识库。',
    '對話會話儲存在本次執行期間；清空會移除全部會話與分組，不影響筆記、提示詞、回憶與知識庫。',
    'Chat sessions are kept for the current run. Clearing removes all sessions and groups without affecting notes, prompts, memories, or the knowledge base.',
  ],
  'settings.general.clearChats': ['清空对话历史', '清空對話歷史', 'Clear chat history'],
  'settings.general.confirmClearChats': [
    '确认清空全部对话',
    '確認清空全部對話',
    'Confirm clearing all chats',
  ],
  'settings.general.cancel': ['取消', '取消', 'Cancel'],
  'settings.general.clearChatsHint': [
    '需要二次确认；清空后无法恢复本次会话记录。',
    '需要二次確認；清空後無法恢復本次會話記錄。',
    'Requires confirmation. Cleared session history cannot be restored.',
  ],
  'settings.general.clearedMessage': [
    '已清空全部对话历史。',
    '已清空全部對話歷史。',
    'Cleared all chat history.',
  ],
  'settings.general.noChatsMessage': [
    '当前环境未注入对话会话，无法清空。',
    '目前環境未注入對話會話，無法清空。',
    'Chat sessions are not available in this environment, so nothing can be cleared.',
  ],
  'settings.general.onboardingTitle': ['首次使用引导', '首次使用引導', 'Getting started guide'],
  'settings.general.onboardingDesc': [
    '重新打开首次配置向导：清空引导完成标记，不会重置模型配置、密钥与笔记。',
    '重新開啟首次設定精靈：清空引導完成標記，不會重設模型設定、金鑰與筆記。',
    'Reopen the initial setup wizard: clears the onboarding completion flag without resetting model settings, keys, or notes.',
  ],
  'settings.general.restartOnboarding': [
    '重新打开初始引导',
    '重新開啟初始引導',
    'Reopen setup wizard',
  ],
  'settings.general.restartMessage': [
    '已重新打开首次使用引导。',
    '已重新開啟首次使用引導。',
    'Reopened the getting started guide.',
  ],
} as const satisfies MessageCatalog;
