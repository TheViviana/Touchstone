import type { ImportStore } from '@ports';

export interface AttachmentInput {
  name: string;
  mediaType?: string;
  bytes: Uint8Array;
}

export interface AttachmentService {
  /** 写入 `attachments/<sha256>.<ext>`，返回可直接写进 Markdown 的工作区相对路径。 */
  save(input: AttachmentInput): Promise<string>;
}

export function createAttachmentService(deps: {
  store: Pick<ImportStore, 'writeAttachment'>;
}): AttachmentService {
  return {
    async save(input) {
      const written = await deps.store.writeAttachment({
        name: input.name,
        mediaType: input.mediaType,
        bytes: input.bytes,
      });
      return written.path;
    },
  };
}
