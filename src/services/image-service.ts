/** 图像生成服务：校验输入、合并已保存默认值、调用端口，并把确认后的图片落盘到 attachments/。 */
import { DEFAULT_LOCALE, TouchstoneError, toTouchstoneError, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { AppConfigStore, ImageGenerationPort } from '@ports';
import { nextId } from './assistant-common';
import type { AttachmentService } from './attachment-service';

export const IMAGE_SIZE_OPTIONS = [
  '1024x1024',
  '1024x1536',
  '1536x1024',
  '512x512',
  '256x256',
  '1792x1024',
  '1024x1792',
  'auto',
] as const;

export const IMAGE_COUNT_MIN = 1;
export const IMAGE_COUNT_MAX = 4;

export interface ImagePreview {
  id: string;
  bytes: Uint8Array;
  mediaType: string;
  extension: string;
  revisedPrompt?: string;
}

export interface ImageGenerationView {
  model: string;
  images: ImagePreview[];
}

export interface ImageService {
  listModels(): Promise<string[]>;
  probe(): Promise<{ model: string; models: string[] }>;
  defaults(): Promise<{ size: string; count: number; sizes: readonly string[] }>;
  generate(
    input: {
      prompt: string;
      size?: string;
      count?: number;
      signal?: AbortSignal;
    },
    locale?: Locale,
  ): Promise<ImageGenerationView>;
  /** 把预览图写到工作区 `attachments/<sha256>.<ext>`，返回工作区相对路径。 */
  save(image: ImagePreview, locale?: Locale): Promise<string>;
  /** 生成可插入正文的 Markdown 图片引用。 */
  markdown(path: string, alt: string, locale?: Locale): string;
}

export interface ImageServiceDeps {
  readonly port: ImageGenerationPort;
  readonly attachments: Pick<AttachmentService, 'save'>;
  readonly config?: Pick<AppConfigStore, 'load'>;
}

export function createImageService(deps: ImageServiceDeps): ImageService {
  async function defaults(): Promise<{ size: string; count: number; sizes: readonly string[] }> {
    let size = '1024x1024';
    let count = 1;
    if (deps.config) {
      try {
        const cfg = await deps.config.load();
        if (cfg.imageSize.trim() !== '') size = cfg.imageSize.trim();
        if (Number.isFinite(cfg.imageCount)) {
          count = Math.min(IMAGE_COUNT_MAX, Math.max(IMAGE_COUNT_MIN, Math.trunc(cfg.imageCount)));
        }
      } catch (error) {
        throw toTouchstoneError(error, 'CONFIG_INVALID');
      }
    }
    return { size, count, sizes: IMAGE_SIZE_OPTIONS };
  }

  return {
    async listModels() {
      return deps.port.listModels();
    },

    async probe() {
      let preferred: string | undefined;
      try {
        preferred = (await deps.config?.load())?.imageModel;
      } catch (error) {
        throw toTouchstoneError(error, 'CONFIG_INVALID');
      }
      return deps.port.probe(preferred?.trim() || undefined);
    },

    defaults,

    async generate(input, locale = DEFAULT_LOCALE) {
      const prompt = input.prompt.trim();
      if (prompt === '') {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.content.image.promptRequired'),
        );
      }
      let cfgModel = '';
      let cfgSize = '1024x1024';
      let cfgCount = 1;
      if (deps.config) {
        try {
          const cfg = await deps.config.load();
          cfgModel = cfg.imageModel.trim();
          cfgSize = cfg.imageSize.trim() || cfgSize;
          cfgCount = Number.isFinite(cfg.imageCount) ? Math.trunc(cfg.imageCount) : 1;
        } catch (error) {
          throw toTouchstoneError(error, 'CONFIG_INVALID');
        }
      }
      const size = (input.size ?? cfgSize).trim() || '1024x1024';
      const count = Math.min(
        IMAGE_COUNT_MAX,
        Math.max(IMAGE_COUNT_MIN, Math.trunc(input.count ?? cfgCount)),
      );
      const outcome = await deps.port.generate({
        prompt,
        ...(cfgModel ? { model: cfgModel } : {}),
        size,
        count,
        ...(input.signal ? { signal: input.signal } : {}),
      });
      return {
        model: outcome.model,
        images: outcome.images.map((image) => ({
          id: nextId('img'),
          bytes: image.bytes,
          mediaType: image.mediaType,
          extension: image.extension,
          ...(image.revisedPrompt ? { revisedPrompt: image.revisedPrompt } : {}),
        })),
      };
    },

    async save(image, locale = DEFAULT_LOCALE) {
      if (image.bytes.length === 0) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.content.image.emptyBytes'),
        );
      }
      return deps.attachments.save({
        name: `generated.${image.extension}`,
        mediaType: image.mediaType,
        bytes: image.bytes,
      });
    },

    markdown(path, alt, locale = DEFAULT_LOCALE) {
      const safe =
        alt
          .replace(/[\r\n]+/g, ' ')
          .replace(/[[\]]/g, '')
          .trim() || translate(locale, 'service.content.image.defaultAlt');
      return `![${safe}](${path})`;
    },
  };
}
