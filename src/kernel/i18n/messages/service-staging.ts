import type { MessageCatalog } from '../types';

/** 服务动态展示文案：导入暂存/发布/预检/校验/解析引擎。 */
export const serviceStagingMessages = {
  'service.staging.review.notFound': [
    '暂存笔记不存在：{noteId}',
    '暫存筆記不存在：{noteId}',
    'Staged note not found: {noteId}',
  ],
  'service.staging.review.missingReport': [
    '缺少覆盖报告，不能{action}：{noteId}',
    '缺少覆蓋報告，不能{action}：{noteId}',
    'Coverage report missing; cannot {action}: {noteId}',
  ],
  'service.staging.action.confirmBlock': ['确认删除块', '確認刪除區塊', 'confirm removed block'],
  'service.staging.action.restoreBlock': ['恢复删除块', '恢復刪除區塊', 'restore removed block'],
  'service.staging.action.acknowledge': ['确认覆盖指标', '確認覆蓋指標', 'confirm coverage metric'],
  'service.staging.action.remeasure': ['重测正文', '重測正文', 're-measure body'],
  'service.staging.retransform.noRecord': [
    '找不到导入记录，不能重转：{noteId}',
    '找不到匯入記錄，不能重轉：{noteId}',
    'No import record found; cannot retransform: {noteId}',
  ],
  'service.staging.retransform.noOutput': [
    '重转没有产出暂存稿：{noteId}',
    '重轉沒有產出暫存稿：{noteId}',
    'Retransform produced no staged note: {noteId}',
  ],
  'service.staging.enterReview.cleanupFailed': [
    '笔记已进入知识库，但暂存稿未清理，请重试「进入审核」：{noteId}',
    '筆記已進入知識庫，但暫存稿未清理，請重試「進入審核」：{noteId}',
    'The note entered the knowledge base but the staged copy was not cleaned up; retry "Enter review": {noteId}',
  ],

  'service.staging.original.binary': [
    '{kind} 原件不是可读文本，无法逐行对比',
    '{kind} 原件不是可讀文字，無法逐行比對',
    '{kind} original is not readable text; cannot compare line by line',
  ],
  'service.staging.original.readFailed': [
    '原件读取失败，无法逐行对比',
    '原件讀取失敗，無法逐行比對',
    'Failed to read the original; cannot compare line by line',
  ],

  'service.staging.pdf.removedReason': [
    '页眉页脚不进入正文（引擎块）',
    '頁首頁尾不進入正文（引擎區塊）',
    'Headers and footers are excluded from the body (engine blocks)',
  ],
  'service.staging.pdf.probeFailed': [
    '探测外部引擎失败：{message}',
    '探測外部引擎失敗：{message}',
    'Failed to probe the external engine: {message}',
  ],
  'service.staging.pdf.mineruTooShort': [
    'MinerU 正文明显少于内置解析（{candidate} 字 < 内置 {reference} 字的 {percent}%），已回退内置解析',
    'MinerU 正文明顯少於內建解析（{candidate} 字 < 內建 {reference} 字的 {percent}%），已回退內建解析',
    'MinerU output is significantly shorter than the built-in parser ({candidate} characters < {percent}% of the built-in {reference} characters); fell back to the built-in parser',
  ],
  'service.staging.pdf.mineruParseFailed': [
    'MinerU 解析失败，已回退内置解析：{message}',
    'MinerU 解析失敗，已回退內建解析：{message}',
    'MinerU parsing failed; fell back to the built-in parser: {message}',
  ],
  'service.staging.pdf.mineruUnavailableError': [
    'MinerU 不可用：{reason}',
    'MinerU 不可用：{reason}',
    'MinerU is unavailable: {reason}',
  ],
  'service.staging.pdf.mineruUnavailableFallback': [
    'MinerU 不可用，已回退内置解析：{reason}',
    'MinerU 不可用，已回退內建解析：{reason}',
    'MinerU is unavailable; fell back to the built-in parser: {reason}',
  ],
  'service.staging.pdf.unavailableDefaultReason': [
    '未检测到可用版本',
    '未偵測到可用版本',
    'No available version detected',
  ],
  'service.staging.pdf.notConfiguredError': [
    '未配置外部 PDF 引擎（MinerU），强制模式无法解析',
    '未設定外部 PDF 引擎（MinerU），強制模式無法解析',
    'No external PDF engine (MinerU) is configured; forced mode cannot parse',
  ],
  'service.staging.pdf.notConfiguredFallback': [
    '未配置外部 PDF 引擎（MinerU），已回退内置解析',
    '未設定外部 PDF 引擎（MinerU），已回退內建解析',
    'No external PDF engine (MinerU) is configured; fell back to the built-in parser',
  ],
  'service.staging.pdf.warningSeparator': ['；', '；', '; '],
  'service.staging.pdf.preflight.routeMineru': [
    '解析预检：{reason}，整本交给 MinerU',
    '解析預檢：{reason}，整本交給 MinerU',
    'Preflight: {reason}; routing the whole document to MinerU',
  ],
  'service.staging.pdf.preflight.reasonScanned': [
    '检测到 {pages}/{total} 页缺少文本层',
    '偵測到 {pages}/{total} 頁缺少文字層',
    '{pages}/{total} pages lack a text layer',
  ],
  'service.staging.pdf.preflight.reasonSparse': [
    '文本层过稀（平均 {chars} 字/页）',
    '文字層過稀（平均 {chars} 字/頁）',
    'the text layer is sparse (average {chars} characters/page)',
  ],
  'service.staging.pdf.preflight.reasonComplex': [
    '多栏/表格页占 {percent}%',
    '多欄/表格頁佔 {percent}%',
    'multi-column/table pages account for {percent}%',
  ],
  'service.staging.pdf.preflight.reasonUnreadable': [
    '{pages} 页无法读取',
    '{pages} 頁無法讀取',
    '{pages} pages are unreadable',
  ],
  'service.staging.pdf.preflight.reasonEmpty': [
    '未检测到可提取文本',
    '未偵測到可擷取文字',
    'no extractable text was detected',
  ],
  'service.staging.pdf.preflight.reasonEncrypted': [
    'PDF 已加密',
    'PDF 已加密',
    'the PDF is encrypted',
  ],
  'service.staging.pdf.preflight.skippedPages': [
    '解析预检：{pages} 页缺少文本层，内置解析将跳过；如需识别这些页请改用 MinerU',
    '解析預檢：{pages} 頁缺少文字層，內建解析將跳過；如需辨識這些頁請改用 MinerU',
    'Preflight: {pages} pages lack a text layer and will be skipped by the built-in parser; switch to MinerU to recognize them',
  ],
  'service.staging.pdf.preflight.failed': [
    '解析预检失败，按原策略继续：{message}',
    '解析預檢失敗，依原策略繼續：{message}',
    'Preflight failed; continuing with the previous strategy: {message}',
  ],
  'service.staging.pdf.preflight.encrypted': [
    'PDF 已加密，请先解除密码再导入',
    'PDF 已加密，請先解除密碼再匯入',
    'The PDF is encrypted; remove the password before importing',
  ],
  'service.staging.image.mineruTooShort': [
    'MinerU 正文明显少于原生 OCR（{candidate} 字 < 原生 {reference} 字的 {percent}%），已回退原生 OCR',
    'MinerU 正文明顯少於原生 OCR（{candidate} 字 < 原生 {reference} 字的 {percent}%），已回退原生 OCR',
    'MinerU output is significantly shorter than native OCR ({candidate} characters < {percent}% of the native {reference} characters); fell back to native OCR',
  ],
  'service.staging.image.mineruParseFailed': [
    'MinerU 解析失败，已回退原生 OCR：{message}',
    'MinerU 解析失敗，已回退原生 OCR：{message}',
    'MinerU parsing failed; fell back to native OCR: {message}',
  ],
  'service.staging.image.mineruUnavailableError': [
    'MinerU 不可用：{reason}',
    'MinerU 不可用：{reason}',
    'MinerU is unavailable: {reason}',
  ],
  'service.staging.image.mineruUnavailableFallback': [
    'MinerU 不可用，已回退原生 OCR：{reason}',
    'MinerU 不可用，已回退原生 OCR：{reason}',
    'MinerU is unavailable; fell back to native OCR: {reason}',
  ],
  'service.staging.image.notConfiguredError': [
    '未配置外部图片引擎（MinerU），强制模式无法解析',
    '未設定外部圖片引擎（MinerU），強制模式無法解析',
    'No external image engine (MinerU) is configured; forced mode cannot parse',
  ],
  'service.staging.image.notConfiguredFallback': [
    '未配置外部图片引擎（MinerU），已回退原生 OCR',
    '未設定外部圖片引擎（MinerU），已回退原生 OCR',
    'No external image engine (MinerU) is configured; fell back to native OCR',
  ],

  'service.staging.publish.notPublishable': [
    '状态为 {status} 的笔记不能发布，需先审核通过',
    '狀態為 {status} 的筆記不能發布，需先審核通過',
    'A note with status {status} cannot be published; review approval is required first',
  ],
  'service.staging.publish.titleOccupied': [
    '发布标题已被另一篇笔记占用：{title}（请先撤回或修改标题/标签）',
    '發布標題已被另一篇筆記佔用：{title}（請先撤回或修改標題/標籤）',
    'The published title is already used by another note: {title} (withdraw it or change the title/tags first)',
  ],
  'service.staging.publish.noRecordToWithdraw': [
    '没有可撤回的发布记录：{noteId}',
    '沒有可撤回的發布記錄：{noteId}',
    'No published record to withdraw: {noteId}',
  ],

  'service.staging.preflight.bridgeUnavailable': [
    'RAG 桥不可用，发布已中止',
    'RAG 橋不可用，發布已中止',
    'The RAG bridge is unavailable; publishing was aborted',
  ],
  'service.staging.preflight.llmUnavailable': [
    'oMLX 不可用，发布已中止',
    'oMLX 不可用，發布已中止',
    'oMLX is unavailable; publishing was aborted',
  ],

  'service.staging.verify.rebuildSpawnFailed': [
    '索引重建进程启动失败',
    '索引重建程序啟動失敗',
    'Failed to start the index rebuild process',
  ],
  'service.staging.verify.rebuildFailed': [
    '索引重建失败（退出码 {exitCode}）',
    '索引重建失敗（退出碼 {exitCode}）',
    'Index rebuild failed (exit code {exitCode})',
  ],
  'service.staging.verify.reloadRejected': [
    'RAG 桥拒绝重载索引',
    'RAG 橋拒絕重載索引',
    'The RAG bridge rejected reloading the index',
  ],
  'service.staging.verify.drift': [
    '索引漂移：chunks={chunks}',
    '索引漂移：chunks={chunks}',
    'Index drift: chunks={chunks}',
  ],
  'service.staging.verify.missingInDocs': [
    '发布文档未出现在 /docs：{title}',
    '發布文件未出現在 /docs：{title}',
    'Published document is missing from /docs: {title}',
  ],
  'service.staging.verify.stillInDocs': [
    '回滚后文档仍在 /docs 中：{title}',
    '回復後文件仍在 /docs 中：{title}',
    'Document is still in /docs after rollback: {title}',
  ],
  'service.staging.verify.rollbackMarkFailed': [
    '回滚失败，且不一致标记也未能写入：{docId}',
    '回復失敗，且不一致標記也未能寫入：{docId}',
    'Rollback failed and the inconsistency marker could not be written: {docId}',
  ],
  'service.staging.verify.rollbackFailed': [
    '回滚失败，知识库已标记不一致：{docId}',
    '回復失敗，知識庫已標記不一致：{docId}',
    'Rollback failed; the knowledge base is marked inconsistent: {docId}',
  ],
  'service.staging.verify.inconsistent': [
    '知识库处于不一致状态，需先人工处置：{docId}',
    '知識庫處於不一致狀態，需先人工處理：{docId}',
    'The knowledge base is in an inconsistent state and requires manual handling first: {docId}',
  ],

  'service.staging.publishStatus.published': ['已发布', '已發布', 'Published'],
  'service.staging.publishStatus.withdrawn': ['已撤回', '已撤回', 'Withdrawn'],
  'service.staging.publishStatus.failed': ['不一致', '不一致', 'Inconsistent'],
  'service.noteSync.notActive': [
    '当前没有可同步的活动笔记',
    '目前沒有可同步的作用中筆記',
    'No active note is available to sync',
  ],
  'service.noteSync.saveFailed': [
    '保存失败，未更新知识库',
    '儲存失敗，未更新知識庫',
    'Save failed; the knowledge base was not updated',
  ],
  'service.noteSync.notPublishable': [
    '当前笔记尚未通过审核，不能同步到知识库',
    '目前筆記尚未通過審核，不能同步到知識庫',
    'This note has not passed review and cannot be synced to the knowledge base',
  ],
} as const satisfies MessageCatalog;
