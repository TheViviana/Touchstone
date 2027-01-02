import type { ErrorCode } from './errors';
import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale, MessageKey } from './i18n';

export interface ErrorGuidance {
  /** 面向用户的一句人话说明。 */
  message: string;
  /** 建议动作文案；没有明确恢复动作时省略。 */
  actionLabel?: string;
  /** 排障文档 `docs/10-TROUBLESHOOTING.md` 中的真实标题锚点（T4 · E3）。 */
  docAnchor: string;
}

/** 帮助链接仓库前缀：与 `scripts/release/latest-json.mjs` 的仓库常量一致。 */
export const ERROR_HELP_BASE_URL =
  'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md';

/** 错误码 → 排障文档章节锚点（中文标题锚点，不随界面语言变化）。 */
const ANCHORS: Record<ErrorCode, { docAnchor: string }> = {
  STATE_INVALID: {
    docAnchor: '其它',
  },
  WORKSPACE_INVALID: {
    docAnchor: '文件与工作区',
  },
  FILE_ESCAPE: {
    docAnchor: '文件与工作区',
  },
  FILE_TOO_LARGE: {
    docAnchor: '文件与工作区',
  },
  IMPORT_UNSUPPORTED: {
    docAnchor: '导入与解析',
  },
  IMPORT_NO_TEXT: {
    docAnchor: '导入与解析',
  },
  IMPORT_PARSE_FAILED: {
    docAnchor: '导入与解析',
  },
  OCR_UNAVAILABLE: {
    docAnchor: '导入与解析',
  },
  COVERAGE_FAILED: {
    docAnchor: '导入与解析',
  },
  RAG_UNAVAILABLE: {
    docAnchor: 'rag-与检索',
  },
  RAG_PUBLISH_FAILED: {
    docAnchor: 'rag-与检索',
  },
  RAG_VERIFY_FAILED: {
    docAnchor: 'rag-与检索',
  },
  RAG_ROLLBACK_FAILED: {
    docAnchor: 'rag-与检索',
  },
  LLM_UNAVAILABLE: {
    docAnchor: '模型与网络',
  },
  LLM_AUTH_FAILED: {
    docAnchor: '模型与网络',
  },
  LLM_STREAM_ABORTED: {
    docAnchor: '模型与网络',
  },
  DB_MIGRATION_FAILED: {
    docAnchor: '数据库',
  },
  CONFIG_INVALID: {
    docAnchor: '配置与密钥',
  },
  CANCELLED: {
    docAnchor: '其它',
  },
  HTTP_TIMEOUT: {
    docAnchor: '模型与网络',
  },
  HTTP_ABORTED: {
    docAnchor: '模型与网络',
  },
  HTTP_TRANSPORT: {
    docAnchor: '模型与网络',
  },
  HTTP_ENDPOINT_REJECTED: {
    docAnchor: '模型与网络',
  },
  HTTP_PATH_REJECTED: {
    docAnchor: '模型与网络',
  },
  HTTP_REQUEST_TOO_LARGE: {
    docAnchor: '模型与网络',
  },
  HTTP_RESPONSE_TOO_LARGE: {
    docAnchor: '模型与网络',
  },
  HTTP_REQUEST_INVALID: {
    docAnchor: '模型与网络',
  },
  HTTP_CHANNEL_FAILED: {
    docAnchor: '模型与网络',
  },
  FILE_NOT_FOUND: {
    docAnchor: '文件与工作区',
  },
  FILE_READ_ONLY: {
    docAnchor: '文件与工作区',
  },
  FILE_PLACEHOLDER: {
    docAnchor: '文件与工作区',
  },
  DISK_FULL: {
    docAnchor: '文件与工作区',
  },
  DB_BUSY: {
    docAnchor: '数据库',
  },
  DB_CORRUPT: {
    docAnchor: '数据库',
  },
  DB_RESTORE_FAILED: {
    docAnchor: '数据库',
  },
  INDEX_NOT_LOADED: {
    docAnchor: 'rag-与检索',
  },
  INDEX_STALE: {
    docAnchor: 'rag-与检索',
  },
  INDEX_DIM_MISMATCH: {
    docAnchor: 'rag-与检索',
  },
  MODEL_UNAVAILABLE: {
    docAnchor: '模型与网络',
  },
  NET_UNAUTHORIZED: {
    docAnchor: '配置与密钥',
  },
  INVALID_INPUT: {
    docAnchor: '其它',
  },
  INTERNAL: {
    docAnchor: '其它',
  },
};

/** 原表带 actionLabel 的错误码（其余码只返回 message 与 docAnchor）。 */
const ACTION_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'WORKSPACE_INVALID',
  'FILE_ESCAPE',
  'FILE_TOO_LARGE',
  'IMPORT_UNSUPPORTED',
  'IMPORT_NO_TEXT',
  'IMPORT_PARSE_FAILED',
  'OCR_UNAVAILABLE',
  'COVERAGE_FAILED',
  'RAG_UNAVAILABLE',
  'RAG_PUBLISH_FAILED',
  'RAG_VERIFY_FAILED',
  'RAG_ROLLBACK_FAILED',
  'LLM_UNAVAILABLE',
  'LLM_AUTH_FAILED',
  'DB_MIGRATION_FAILED',
  'CONFIG_INVALID',
  'HTTP_TIMEOUT',
  'HTTP_TRANSPORT',
  'HTTP_ENDPOINT_REJECTED',
  'HTTP_PATH_REJECTED',
  'HTTP_REQUEST_TOO_LARGE',
  'HTTP_RESPONSE_TOO_LARGE',
  'HTTP_REQUEST_INVALID',
  'HTTP_CHANNEL_FAILED',
  'FILE_NOT_FOUND',
  'FILE_READ_ONLY',
  'FILE_PLACEHOLDER',
  'DISK_FULL',
  'DB_CORRUPT',
  'DB_RESTORE_FAILED',
  'INDEX_NOT_LOADED',
  'INDEX_STALE',
  'INDEX_DIM_MISMATCH',
  'MODEL_UNAVAILABLE',
  'NET_UNAUTHORIZED',
  'INVALID_INPUT',
  'INTERNAL',
]);

/** 错误码 → 本地化人话 → 可选动作 → 排障文档锚点的统一口径（C5 / T4 · E3）。 */
export function describeError(code: ErrorCode, locale: Locale = DEFAULT_LOCALE): ErrorGuidance {
  const guidance: ErrorGuidance = {
    message: translate(locale, `errors.${code}.message` as MessageKey),
    docAnchor: ANCHORS[code].docAnchor,
  };
  if (ACTION_CODES.has(code)) {
    guidance.actionLabel = translate(locale, `errors.${code}.action` as MessageKey);
  }
  return guidance;
}

/** 错误码 → GitHub 排障文档对应章节链接（纯字符串拼接，零 IO，不依赖 locale）。 */
export function errorHelpUrl(code: ErrorCode): string {
  return `${ERROR_HELP_BASE_URL}#${describeError(code).docAnchor}`;
}

/** 详情脱敏：把 `/Users/<name>` 这类本机主目录前缀替换为 `<home>`，避免界面回显与泄漏（对齐发布脱敏口径）。 */
export function redactHomePath(text: string): string {
  return text.replace(/\/(?:Users|home)\/[^/\s"'<>]+/g, '<home>');
}
