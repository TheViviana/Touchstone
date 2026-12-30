import type { MessageCatalog } from '../types';

/** 服务动态展示文案：工作区存储、默认笔记标题、笔记删除/生命周期。 */
export const serviceWorkspaceMessages = {
  'service.workspace.untitledNote': ['未命名笔记', '未命名筆記', 'Untitled note'],

  'service.workspace.loading': ['正在读取工作区…', '正在讀取工作區…', 'Loading workspace…'],
  'service.workspace.saved': ['已保存', '已儲存', 'Saved'],
  'service.workspace.reloaded': [
    '已重新加载磁盘版本',
    '已重新載入磁碟版本',
    'Reloaded the on-disk version',
  ],
  'service.workspace.reloadFailed': ['重新加载失败', '重新載入失敗', 'Reload failed'],
  'service.workspace.externalChanged': [
    '文件已在外部修改，需选择处理方式',
    '檔案已在外部修改，需選擇處理方式',
    'The file was changed externally; choose how to resolve it',
  ],
  'service.workspace.conflictBlocked': [
    '文件已被外部修改，需选择处理方式',
    '檔案已被外部修改，需選擇處理方式',
    'The file was modified externally; choose how to resolve it',
  ],
  'service.workspace.savedUnsynced': [
    '已保存，仍有未保存的修改',
    '已儲存，仍有未儲存的修改',
    'Saved; unsaved changes remain',
  ],
  'service.workspace.saveFailed': ['保存失败', '儲存失敗', 'Save failed'],
  'service.workspace.loadedNotes': [
    '已加载 {count} 篇笔记',
    '已載入 {count} 篇筆記',
    'Loaded {count} note|Loaded {count} notes',
  ],
  'service.workspace.empty': [
    '工作区为空，新建一篇笔记开始',
    '工作區為空，新建一篇筆記開始',
    'Workspace is empty. Create a note to get started.',
  ],
  'service.workspace.loadedWithIssues': [
    '{base}，{count} 篇无法解析',
    '{base}，{count} 篇無法解析',
    '{base}; {count} note could not be parsed|{base}; {count} notes could not be parsed',
  ],
  'service.workspace.loadFailed': ['工作区读取失败', '工作區讀取失敗', 'Failed to load workspace'],
  'service.workspace.openFailed': ['打开失败', '開啟失敗', 'Open failed'],
  'service.workspace.baselineFailed': [
    '生成保真基线失败，未新建笔记',
    '產生保真基線失敗，未新建筆記',
    'Failed to generate the fidelity baseline; no note was created',
  ],
  'service.workspace.created': ['已新建笔记', '已新建筆記', 'Note created'],
  'service.workspace.createFailed': ['新建失败', '新建失敗', 'Create failed'],
  'service.workspace.unsaved': ['未保存', '未儲存', 'Unsaved'],
  'service.workspace.deleteFailed': ['删除失败', '刪除失敗', 'Delete failed'],
  'service.workspace.copyTitle': ['{title}（副本）', '{title}（副本）', '{title} (copy)'],
  'service.workspace.copySavedDirty': [
    '已另存副本，写盘期间的新编辑尚未保存',
    '已另存副本，寫盤期間的新編輯尚未儲存',
    'Saved a copy; edits made during the write are not saved yet',
  ],
  'service.workspace.copySaved': ['已另存副本', '已另存副本', 'Copy saved'],
  'service.workspace.copyFailed': ['另存副本失败', '另存副本失敗', 'Failed to save copy'],
  'service.workspace.overwritten': ['已强制覆盖', '已強制覆蓋', 'Overwritten'],
  'service.workspace.overwrittenDirty': [
    '已强制覆盖，写盘期间的新编辑尚未保存',
    '已強制覆蓋，寫盤期間的新編輯尚未儲存',
    'Overwritten; edits made during the write are not saved yet',
  ],
  'service.workspace.overwriteFailed': ['覆盖失败', '覆蓋失敗', 'Overwrite failed'],

  'service.workspace.delete.confirmFailed': [
    '无法确认发布状态，已取消删除：{reason}',
    '無法確認發布狀態，已取消刪除：{reason}',
    'Could not confirm publication status; deletion cancelled: {reason}',
  ],
  'service.workspace.delete.recordFailed': [
    '发布记录处于不一致状态，需先处置后再删除',
    '發布記錄處於不一致狀態，需先處置後再刪除',
    'The publication record is in an inconsistent state; resolve it before deleting',
  ],
  'service.workspace.delete.withdrawRequired': [
    '已发布笔记需先撤回发布再删除',
    '已發布筆記需先撤回發布再刪除',
    'Published notes must be withdrawn before deletion',
  ],
  'service.workspace.delete.withdrawFailed': [
    '撤回发布失败，笔记未删除：{reason}',
    '撤回發布失敗，筆記未刪除：{reason}',
    'Failed to withdraw publication; the note was not deleted: {reason}',
  ],
  'service.workspace.delete.withdrawnAndCleaned': [
    '已撤回发布并删除，RAG 记录与索引已清理',
    '已撤回發布並刪除，RAG 記錄與索引已清理',
    'Withdrawn and deleted; RAG records and index were cleaned up',
  ],
  'service.workspace.delete.withdrawn': [
    '已撤回发布并删除',
    '已撤回發布並刪除',
    'Withdrawn and deleted',
  ],
  'service.workspace.delete.removedAndCleaned': [
    '已删除，并清理 RAG 记录、原件与导入残留',
    '已刪除，並清理 RAG 記錄、原件與匯入殘留',
    'Deleted; RAG records, original files, and import leftovers were cleaned up',
  ],
  'service.workspace.delete.removedToTrash': [
    '已删除，移入 {trash}',
    '已刪除，移入 {trash}',
    'Deleted; moved to {trash}',
  ],
  'service.workspace.delete.incomplete': [
    '删除未完成，笔记仍保留：{reason}；确认知识库索引可用后点击「重试删除清理」（重试幂等）',
    '刪除未完成，筆記仍保留：{reason}；確認知識庫索引可用後點擊「重試刪除清理」（重試冪等）',
    'Deletion did not complete; the note remains: {reason}. Once the knowledge base index is available, click "Retry delete cleanup" (retries are idempotent).',
  ],
} as const satisfies MessageCatalog;
