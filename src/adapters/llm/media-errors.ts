import { TouchstoneError } from '@kernel';

/** 图像 / 语音服务的 HTTP 与传输错误映射（错误信息不含 Key 与请求正文）。 */
export function assertMediaStatus(status: number, label: string, settingPage: string): void {
  if (status >= 200 && status < 300) return;
  if (status === 401 || status === 403) {
    throw new TouchstoneError(
      'LLM_AUTH_FAILED',
      `${label}鉴权失败（${status}）：请在「设置 → ${settingPage}」检查 API Key`,
    );
  }
  if (status === 404) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label}返回 404：请检查服务地址、模型名或接口路径是否正确`,
    );
  }
  if (status === 429) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label}返回 429：请求过于频繁或额度不足，请稍后重试`,
    );
  }
  if (status === 507) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label}返回 507：服务磁盘或显存空间不足，请清理后重试`,
    );
  }
  if (status >= 500) {
    throw new TouchstoneError('LLM_UNAVAILABLE', `${label}暂时不可用（${status}），请稍后重试`);
  }
  throw new TouchstoneError('LLM_UNAVAILABLE', `${label}返回 ${status}`);
}

export function mapMediaError(
  error: unknown,
  label: string,
  signal?: AbortSignal,
): TouchstoneError {
  if (signal?.aborted === true) return new TouchstoneError('CANCELLED', '已取消');
  if (error instanceof TouchstoneError) return error;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : error == null ? '' : String(error);
  if (name === 'AbortError' || name === 'CANCELLED') {
    return new TouchstoneError('CANCELLED', '已取消');
  }
  if (name === 'LLM_AUTH_FAILED') {
    return new TouchstoneError('LLM_AUTH_FAILED', message || `${label}鉴权失败`);
  }
  if (name === 'HTTP_TIMEOUT' || message.includes('超时')) {
    return new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label}请求超时：请检查服务是否在运行，或在设置里调大超时时间`,
    );
  }
  return new TouchstoneError('LLM_UNAVAILABLE', `${label}无法连接：${message || '网络错误'}`);
}

/** 从 `/v1/models` 响应里取模型 id；兼容 `data[].id` 与 `models[]` 两种常见形态。 */
export function parseModelsPayload(text: string, label: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new TouchstoneError('LLM_UNAVAILABLE', `${label}返回的模型列表不是合法 JSON`);
  }
  const record = (parsed && typeof parsed === 'object' ? parsed : {}) as {
    data?: unknown;
    models?: unknown;
  };
  const raw = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : null;
  if (!raw) {
    throw new TouchstoneError('LLM_UNAVAILABLE', `${label}返回的模型列表缺少 data 字段`);
  }
  const result: string[] = [];
  for (const item of raw) {
    const value =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? ((item as { id?: unknown; name?: unknown }).id ?? (item as { name?: unknown }).name)
          : undefined;
    if (typeof value === 'string' && value.trim() !== '' && !result.includes(value.trim())) {
      result.push(value.trim());
    }
  }
  return result;
}
