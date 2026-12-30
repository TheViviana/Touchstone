import type { Note, PublishIdentity } from '@kernel';
import {
  TouchstoneError,
  docIdFor,
  docUuidFor,
  formatPublishedAt,
  tokenCountEstimate,
  wordCount,
} from '@kernel';
import type {
  Clock,
  PublishInput,
  PublishLog,
  PublishLogWriter,
  PublishRecord,
  PublishStorage,
  RagPublisher,
} from '@ports';

/** 6.5 的固定常量：`docAuthor` 不提供覆盖入口，`chunkSource` 恒为空串。 */
export const PUBLISH_DOC_AUTHOR = 'Touchstone';
export const PUBLISH_DESCRIPTION = '由砚发布的已审核笔记';
export const PUBLISH_DOC_SOURCE = 'touchstone:v1';

const DEFAULT_DOCS_DIR = 'custom-documents';
const DEFAULT_LOG_DIR = '.touchstone/publish-log';
const DEFAULT_TRASH_DIR = '.touchstone/trash';

/** AnythingLLM `custom-documents` 的单篇文档结构（`Prompt.md` 6.5 实测格式）。 */
export interface AnythingLlmDocument {
  id: string;
  url: string;
  title: string;
  docAuthor: string;
  description: string;
  docSource: string;
  chunkSource: string;
  published: string;
  wordCount: number;
  token_count_estimate: number;
  pageContent: string;
}

export interface PublishDocumentInput {
  storage: PublishStorage;
  /** 目标文档路径，通常是 `<docsDir>/<docId>.json`。 */
  path: string;
  identity: PublishIdentity;
  note: Note;
  publishedAt: string;
}

async function discardTemp(storage: PublishStorage, temp: string, cause: unknown): Promise<void> {
  try {
    await storage.remove(temp);
  } catch (cleanup) {
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      `Publish failed and the temporary file was not cleaned up: ${temp}`,
      {
        cause: { write: cause, cleanup },
      },
    );
  }
}

/** 文本原子写：临时文件 + rename；任何一步失败都映射为 RAG_PUBLISH_FAILED 并清理临时文件。 */
async function writeTextAtomic(
  storage: PublishStorage,
  path: string,
  contents: string,
): Promise<void> {
  let temp: string;
  try {
    temp = await storage.writeTemp(path, contents);
  } catch (error) {
    throw new TouchstoneError('RAG_PUBLISH_FAILED', `Failed to write publish file: ${path}`, {
      cause: error,
    });
  }
  try {
    await storage.rename(temp, path);
  } catch (error) {
    await discardTemp(storage, temp, error);
    throw new TouchstoneError('RAG_PUBLISH_FAILED', `Failed to write publish file: ${path}`, {
      cause: error,
    });
  }
}

function writeJsonAtomic(storage: PublishStorage, path: string, value: unknown): Promise<void> {
  return writeTextAtomic(storage, path, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * 按 `Prompt.md` 6.5 生成并原子写入一篇发布文档。
 * `id` 用 UUIDv5 全值、`title` 用冻结的发布标题、`pageContent` 只含正文（不含 frontmatter）。
 */
export async function publishDocument(
  input: PublishDocumentInput,
): Promise<{ document: AnythingLlmDocument; path: string }> {
  const words = wordCount(input.note.body);
  const document: AnythingLlmDocument = {
    id: input.identity.docUuid,
    url: `touchstone://note/${input.identity.noteId}`,
    title: input.identity.publishedTitle,
    docAuthor: PUBLISH_DOC_AUTHOR,
    description: PUBLISH_DESCRIPTION,
    docSource: PUBLISH_DOC_SOURCE,
    chunkSource: '',
    published: formatPublishedAt(input.publishedAt),
    wordCount: words,
    token_count_estimate: tokenCountEstimate(words),
    pageContent: input.note.body,
  };
  await writeJsonAtomic(input.storage, input.path, document);
  return { document, path: input.path };
}

export interface AnythingLlmOptions {
  storage: PublishStorage;
  clock: Clock;
  docsDir?: string;
  logDir?: string;
  trashDir?: string;
}

export interface AnythingLlmPublisher extends RagPublisher, PublishLog, PublishLogWriter {
  /** 删除笔记后的彻底清理：移除发布记录与该文档的所有落盘副本（不重建索引）。 */
  purge(docId: string): Promise<void>;
}

/**
 * AnythingLLM 文件契约适配器：文档写入、发布记录（publish-log）读写与撤回都走同一个
 * `PublishStorage`。重建、重载、校验的事务编排在 `src/services/publish-verifier.ts`；
 * 适配器只提供文件动作与"把不一致写进记录"这一步。
 */
export function createAnythingLlmPublisher(options: AnythingLlmOptions): AnythingLlmPublisher {
  const { storage, clock } = options;
  const docsDir = options.docsDir ?? DEFAULT_DOCS_DIR;
  const logDir = options.logDir ?? DEFAULT_LOG_DIR;
  const trashDir = options.trashDir ?? DEFAULT_TRASH_DIR;

  const logPathOf = (docId: string) => `${logDir}/${docId}.json`;
  const docPathOf = (docId: string) => `${docsDir}/${docId}.json`;

  async function readRecord(docId: string): Promise<PublishRecord | null> {
    const raw = await storage.read(logPathOf(docId));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as PublishRecord;
    } catch {
      throw new TouchstoneError(
        'STATE_INVALID',
        `Publish record is corrupted: ${logPathOf(docId)}`,
      );
    }
  }

  function trashPathOf(docPath: string): string {
    const name = docPath.slice(docPath.lastIndexOf('/') + 1);
    const stamp = clock.now().replace(/[^0-9A-Za-z]/g, '');
    return `${trashDir}/${stamp}/${name}`;
  }

  /** 记录写失败后把文档恢复成发布前的字节；连恢复都失败才升级为 RAG_ROLLBACK_FAILED。 */
  async function restoreDocument(docPath: string, previous: string | null): Promise<void> {
    try {
      if (previous === null) {
        await storage.remove(docPath);
        return;
      }
      await writeTextAtomic(storage, docPath, previous);
    } catch (error) {
      throw new TouchstoneError(
        'RAG_ROLLBACK_FAILED',
        `Could not restore the previous document after publish record write failed: ${docPath}`,
        {
          cause: error,
        },
      );
    }
  }

  return {
    async publish(input: PublishInput): Promise<PublishRecord> {
      const expected = docIdFor(input.note.id);
      if (input.docId !== expected) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `docId does not match note ID: ${input.docId} ≠ ${expected}`,
        );
      }

      const docPath = docPathOf(input.docId);
      const existing = await readRecord(input.docId);
      const previousText = await storage.read(docPath);
      const previousTitles = existing
        ? [...existing.previousPublishedTitles, existing.publishedTitle].filter(
            (title, index, all) => title !== input.title && all.indexOf(title) === index,
          )
        : [];

      const { document } = await publishDocument({
        storage,
        path: docPath,
        identity: {
          noteId: input.note.id,
          docId: input.docId,
          docUuid: docUuidFor(input.note.id),
          publishedTitle: input.title,
        },
        note: input.note,
        publishedAt: clock.now(),
      });

      const record: PublishRecord = {
        noteId: input.note.id,
        docId: input.docId,
        docUuid: document.id,
        docPath,
        publishedTitle: input.title,
        previousPublishedTitles: previousTitles,
        contentHash: input.contentHash,
        publishedAt: document.published,
        status: 'published',
        previousDocPath: existing && existing.docPath !== docPath ? existing.docPath : null,
      };

      try {
        await writeJsonAtomic(storage, logPathOf(input.docId), record);
      } catch (error) {
        await restoreDocument(docPath, previousText);
        throw error;
      }
      return record;
    },

    async withdraw(record: PublishRecord): Promise<void> {
      const current = await storage.read(record.docPath);
      if (current === null) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `Published document not found; cannot withdraw: ${record.docPath}`,
        );
      }
      const target = trashPathOf(record.docPath);
      try {
        await storage.rename(record.docPath, target);
      } catch (error) {
        throw new TouchstoneError(
          'RAG_PUBLISH_FAILED',
          `Failed to move the published document to trash: ${record.docPath}`,
          {
            cause: error,
          },
        );
      }
      try {
        await writeJsonAtomic(storage, logPathOf(record.docId), {
          ...record,
          status: 'withdrawn',
        });
      } catch (error) {
        try {
          await storage.rename(target, record.docPath);
        } catch (restoreError) {
          throw new TouchstoneError(
            'RAG_ROLLBACK_FAILED',
            `Could not restore the document after withdrawal failed: ${record.docPath}`,
            { cause: restoreError },
          );
        }
        throw error;
      }
    },

    /**
     * 标记不一致：回滚失败时把 `publish-log` 的状态改为 `failed`，
     * 后续发布看到该状态即阻断（`Prompt.md` 6.6）。文件与索引的恢复不在这里。
     */
    async rollback(record: PublishRecord): Promise<void> {
      try {
        await writeJsonAtomic(storage, logPathOf(record.docId), {
          ...record,
          status: 'failed',
        });
      } catch (error) {
        throw new TouchstoneError(
          'RAG_ROLLBACK_FAILED',
          `Could not mark the document as inconsistent: ${record.docId}`,
          { cause: error },
        );
      }
    },

    async write(record: PublishRecord): Promise<void> {
      await writeJsonAtomic(storage, logPathOf(record.docId), record);
    },

    async remove(docId: string): Promise<void> {
      await storage.remove(logPathOf(docId));
    },

    async purge(docId: string) {
      const record = await readRecord(docId);
      if (record) {
        await storage.remove(record.docPath);
        if (record.previousDocPath && record.previousDocPath !== record.docPath) {
          await storage.remove(record.previousDocPath);
        }
      }
      await storage.remove(docPathOf(docId));
      await storage.remove(logPathOf(docId));
    },

    read: readRecord,

    async list() {
      const names = await storage.list(logDir);
      const records: PublishRecord[] = [];
      for (const name of names) {
        if (!name.endsWith('.json')) continue;
        const record = await readRecord(name.slice(0, -'.json'.length));
        if (record) records.push(record);
      }
      return records;
    },
  };
}
