/**
 * OpenAI 兼容图像生成适配器（ADR 0046）：`GET /v1/models` 发现图像模型，
 * `POST /v1/images/generations` 生成；同时接受 `b64_json` 与 `url` 两种返回。
 */
import { TouchstoneError, filterImageModels, pickMediaModel } from '@kernel';
import type {
  GeneratedImageDraft,
  ImageGenerationOutcome,
  ImageGenerationPort,
  ImageGenerateRequest,
  ImageTransport,
  MediaProbeResult,
} from '@ports';
import { detectImageType, decodeBase64 } from '../media-encode';
import { assertMediaStatus, mapMediaError, parseModelsPayload } from './media-errors';

const LABEL = '图像生成服务';
const PAGE = '图像生成';

export interface OpenAiImageAdapterOptions {
  readonly transport: ImageTransport;
}

function parseImagesResponse(
  text: string,
): Array<{ b64?: unknown; url?: unknown; revisedPrompt?: unknown }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new TouchstoneError('LLM_UNAVAILABLE', '图像服务返回了非预期响应（不是合法 JSON）');
  }
  const data =
    parsed && typeof parsed === 'object' ? (parsed as { data?: unknown }).data : undefined;
  if (!Array.isArray(data)) {
    throw new TouchstoneError('LLM_UNAVAILABLE', '图像服务返回了非预期响应（缺少 data 数组）');
  }
  return data.map((item) => {
    const record = (item && typeof item === 'object' ? item : {}) as {
      b64_json?: unknown;
      url?: unknown;
      revised_prompt?: unknown;
    };
    return { b64: record.b64_json, url: record.url, revisedPrompt: record.revised_prompt };
  });
}

export function createOpenAiImageAdapter(options: OpenAiImageAdapterOptions): ImageGenerationPort {
  const transport = options.transport;

  async function listModels(signal?: AbortSignal): Promise<string[]> {
    try {
      const response = await transport.models(signal);
      assertMediaStatus(response.status, LABEL, PAGE);
      return parseModelsPayload(response.text, LABEL);
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  function resolveModel(models: string[], preferred: string | undefined): string {
    const wanted = preferred?.trim() ?? '';
    if (wanted !== '') return wanted;
    const picked = pickMediaModel(models, wanted, 'image');
    if (picked === '') {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        `未在服务模型列表里发现图像模型（共 ${models.length} 个）；请确认服务支持 /v1/images/generations，或在设置里重新检测`,
      );
    }
    return picked;
  }

  async function probe(preferred?: string, signal?: AbortSignal): Promise<MediaProbeResult> {
    try {
      const models = await listModels(signal);
      const wanted = preferred?.trim() ?? '';
      if (wanted !== '') {
        if (!models.includes(wanted)) {
          throw new TouchstoneError(
            'LLM_UNAVAILABLE',
            `已连接的模型里没有「${wanted}」；请点击「重新检测」从列表中选择`,
          );
        }
        return { model: wanted, models };
      }
      const discovered = filterImageModels(models);
      return { model: resolveModel(models, ''), models: discovered };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  async function generate(request: ImageGenerateRequest): Promise<ImageGenerationOutcome> {
    const signal = request.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', '已取消');
    try {
      const models = await listModels(signal);
      const model = resolveModel(models, request.model);
      const count = Math.min(4, Math.max(1, Math.trunc(request.count ?? 1)));
      const body = JSON.stringify({
        model,
        prompt: request.prompt,
        n: count,
        ...(request.size ? { size: request.size } : {}),
      });
      const response = await transport.generate(body, signal);
      assertMediaStatus(response.status, LABEL, PAGE);
      const items = parseImagesResponse(response.text);
      const images: GeneratedImageDraft[] = [];
      for (const item of items) {
        const revised = typeof item.revisedPrompt === 'string' ? item.revisedPrompt : undefined;
        if (typeof item.b64 === 'string' && item.b64.trim() !== '') {
          let bytes: Uint8Array;
          try {
            bytes = decodeBase64(item.b64);
          } catch {
            throw new TouchstoneError('LLM_UNAVAILABLE', '图像服务返回的 base64 图片无法解码');
          }
          if (bytes.length === 0) continue;
          const type = detectImageType(bytes);
          images.push({ ...type, bytes, ...(revised ? { revisedPrompt: revised } : {}) });
          continue;
        }
        if (typeof item.url === 'string' && item.url.trim() !== '') {
          const downloaded = await transport.fetchImage(item.url.trim(), signal);
          if (downloaded.status < 200 || downloaded.status >= 300) {
            throw new TouchstoneError(
              'LLM_UNAVAILABLE',
              `下载生成的图片失败（${downloaded.status}）：请确认服务返回的图片地址可访问`,
            );
          }
          if (downloaded.bytes.length === 0) continue;
          const type = detectImageType(downloaded.bytes, downloaded.contentType);
          images.push({
            ...type,
            bytes: downloaded.bytes,
            ...(revised ? { revisedPrompt: revised } : {}),
          });
        }
      }
      if (images.length === 0) {
        throw new TouchstoneError('LLM_UNAVAILABLE', '图像服务未返回图片数据（data 为空）');
      }
      return { model, images };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  return { listModels, probe, generate };
}
