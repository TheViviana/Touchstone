import { TouchstoneError } from '@kernel';

/** 图像 / 语音服务的 HTTP 与传输错误映射（错误信息不含 Key 与请求正文）。 */
export function assertMediaStatus(status: number, label: string, settingPage: string): void {
  if (status >= 200 && status < 300) return;
  if (status === 401 || status === 403) {
    throw new TouchstoneError(
      'LLM_AUTH_FAILED',
      `${label} authentication failed (${status}): check the API key in Settings → ${settingPage}`,
    );
  }
  if (status === 404) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} returned 404: check the service URL, model name, and API path`,
    );
  }
  if (status === 429) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} returned 429: too many requests or quota exceeded, try again later`,
    );
  }
  if (status === 507) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} returned 507: insufficient disk or GPU memory, free some space and retry`,
    );
  }
  if (status >= 500) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} is temporarily unavailable (${status}), try again later`,
    );
  }
  throw new TouchstoneError('LLM_UNAVAILABLE', `${label} returned ${status}`);
}

export function mapMediaError(
  error: unknown,
  label: string,
  signal?: AbortSignal,
): TouchstoneError {
  if (signal?.aborted === true) return new TouchstoneError('CANCELLED', 'Cancelled');
  if (error instanceof TouchstoneError) return error;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : error == null ? '' : String(error);
  if (name === 'AbortError' || name === 'CANCELLED') {
    return new TouchstoneError('CANCELLED', 'Cancelled');
  }
  if (name === 'LLM_AUTH_FAILED') {
    return new TouchstoneError('LLM_AUTH_FAILED', message || `${label} authentication failed`);
  }
  if (
    name === 'HTTP_TIMEOUT' ||
    message.includes('超时') ||
    message.toLowerCase().includes('timeout')
  ) {
    return new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} request timed out: check that the service is running or increase the timeout in Settings`,
    );
  }
  return new TouchstoneError(
    'LLM_UNAVAILABLE',
    `${label} is unreachable: ${message || 'network error'}`,
  );
}

/** 从 `/v1/models` 响应里取模型 id；兼容 `data[].id` 与 `models[]` 两种常见形态。 */
export function parseModelsPayload(text: string, label: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} returned a model list that is not valid JSON`,
    );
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
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${label} returned a model list without a data field`,
    );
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
