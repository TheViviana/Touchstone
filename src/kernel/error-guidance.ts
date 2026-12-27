import type { ErrorCode } from './errors';

export interface ErrorGuidance {
  /** 面向用户的一句人话说明。 */
  message: string;
  /** 建议动作文案；没有明确恢复动作时省略。 */
  actionLabel?: string;
}

const GUIDANCE: Record<ErrorCode, ErrorGuidance> = {
  STATE_INVALID: { message: '操作状态已变化，请刷新后重试' },
  WORKSPACE_INVALID: {
    message: '工作区目录不可用，可能被移动或改名',
    actionLabel: '检查工作区路径',
  },
  FILE_ESCAPE: { message: '文件路径超出工作区范围，已阻止访问', actionLabel: '检查文件路径' },
  FILE_TOO_LARGE: { message: '文件体积超过允许上限', actionLabel: '检查文件大小' },
  IMPORT_UNSUPPORTED: { message: '暂不支持导入该格式', actionLabel: '更换文件格式' },
  IMPORT_NO_TEXT: { message: '该文件没有可提取的文本', actionLabel: '更换文件' },
  IMPORT_PARSE_FAILED: { message: '文件解析失败，未能提取有效内容', actionLabel: '检查文件内容' },
  COVERAGE_FAILED: { message: '导入转换保真度未达标', actionLabel: '检查转换结果' },
  RAG_UNAVAILABLE: { message: '检索服务暂不可用', actionLabel: '打开设置检查检索配置' },
  RAG_PUBLISH_FAILED: { message: '发布到知识库失败', actionLabel: '检查检索服务' },
  RAG_VERIFY_FAILED: { message: '发布结果校验未通过', actionLabel: '重试发布' },
  RAG_ROLLBACK_FAILED: {
    message: '发布回滚失败，文档状态可能不一致',
    actionLabel: '检查知识库文件',
  },
  LLM_UNAVAILABLE: { message: '模型服务暂不可用', actionLabel: '检查模型配置' },
  LLM_AUTH_FAILED: { message: '模型服务鉴权失败', actionLabel: '打开设置检查密钥' },
  LLM_STREAM_ABORTED: { message: '模型输出已中断' },
  DB_MIGRATION_FAILED: { message: '本地数据库迁移失败', actionLabel: '检查磁盘空间' },
  CONFIG_INVALID: { message: '配置文件无效', actionLabel: '打开配置文件夹' },
  CANCELLED: { message: '操作已取消' },
  HTTP_TIMEOUT: { message: '网络请求超时', actionLabel: '检查网络后重试' },
  HTTP_ABORTED: { message: '网络请求已中止' },
  HTTP_TRANSPORT: { message: '网络连接失败', actionLabel: '检查网络或服务地址' },
  HTTP_ENDPOINT_REJECTED: {
    message: '请求地址不在允许范围内',
    actionLabel: '检查服务地址配置',
  },
  HTTP_PATH_REJECTED: { message: '请求路径不被允许', actionLabel: '检查接口路径' },
  HTTP_REQUEST_TOO_LARGE: { message: '请求内容过大', actionLabel: '精简内容后重试' },
  HTTP_RESPONSE_TOO_LARGE: { message: '响应内容过大', actionLabel: '检查服务配置' },
  HTTP_REQUEST_INVALID: { message: '请求参数无效', actionLabel: '检查配置' },
  HTTP_CHANNEL_FAILED: { message: '本地通信通道失败', actionLabel: '重启应用' },
  FILE_NOT_FOUND: { message: '文件不存在', actionLabel: '检查文件是否被移动' },
  FILE_READ_ONLY: { message: '文件或目录只读', actionLabel: '打开所在文件夹' },
  FILE_PLACEHOLDER: { message: '文件尚未从 iCloud 下载', actionLabel: '在访达中下载' },
  DISK_FULL: { message: '磁盘空间不足', actionLabel: '清理磁盘后重试' },
  DB_BUSY: { message: '数据库正忙，请稍后重试' },
  DB_CORRUPT: { message: '本地数据库已损坏', actionLabel: '从 Markdown 重建数据库' },
  DB_RESTORE_FAILED: {
    message: '数据库备份恢复失败，当前数据库未被替换',
    actionLabel: '检查备份文件',
  },
  INDEX_NOT_LOADED: { message: '检索索引尚未加载', actionLabel: '打开设置重建索引' },
  INDEX_STALE: { message: '检索索引已过期', actionLabel: '重建索引' },
  INDEX_DIM_MISMATCH: { message: '索引向量维度与模型不一致', actionLabel: '重建索引' },
  MODEL_UNAVAILABLE: { message: '模型未加载或不可用', actionLabel: '打开设置检查模型' },
  NET_UNAUTHORIZED: { message: '网络服务鉴权失败', actionLabel: '检查访问密钥' },
  INVALID_INPUT: { message: '输入内容或路径不合法', actionLabel: '检查输入' },
  INTERNAL: { message: '内部错误，请稍后重试', actionLabel: '打开诊断与维护' },
};

/** 错误码 → 人话 → 可选动作的统一口径（C5）。 */
export function describeError(code: ErrorCode): ErrorGuidance {
  return GUIDANCE[code];
}
