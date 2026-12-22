import type { Note } from '@kernel';

export type PublishStatus = 'published' | 'withdrawn' | 'failed';

/**
 * 一条发布记录，落盘为 `publish-log/<docId>.json`（`Prompt.md` 5.1）：
 * 一个文档一个文件，字段用 camelCase；`previousPublishedTitles` 用于改名后旧答案回跳。
 */
export interface PublishRecord {
  noteId: string;
  docId: string;
  docUuid: string;
  docPath: string;
  publishedTitle: string;
  previousPublishedTitles: string[];
  contentHash: string;
  publishedAt: string;
  status: PublishStatus;
  previousDocPath: string | null;
}

export interface PublishInput {
  note: Note;
  docId: string;
  title: string;
  contentHash: string;
}

export interface RagPublisher {
  publish(input: PublishInput): Promise<PublishRecord>;
  withdraw(record: PublishRecord): Promise<void>;
  /** 把该文档标记为不一致（`status='failed'`）；文件与索引的恢复由发布校验器编排。 */
  rollback(record: PublishRecord): Promise<void>;
}

/** 只读发布记录：按 docId 读一条、列出全部，供标题反查与撤回定位。 */
export interface PublishLog {
  read(docId: string): Promise<PublishRecord | null>;
  list(): Promise<PublishRecord[]>;
}

/** 写侧发布记录：回滚要写回旧记录或删掉本次新建的记录；与只读面分开，读侧不拿写权限。 */
export interface PublishLogWriter {
  write(record: PublishRecord): Promise<void>;
  remove(docId: string): Promise<void>;
}

/**
 * 发布文件系统的最小面：`custom-documents` 与 `publish-log` 都经它落盘。
 * 写盘固定「临时文件 → rename」，因此拆成 `writeTemp` / `rename` 两步，失败可在测试里注入。
 */
export interface PublishStorage {
  /** 读文本；文件不存在返回 null（首次发布是正常态，不是错误）。 */
  read(path: string): Promise<string | null>;
  /** 写同目录临时文件并返回其路径；不覆盖目标文件。 */
  writeTemp(path: string, contents: string): Promise<string>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** 列出目录下的文件名；目录不存在返回空数组。 */
  list(dir: string): Promise<string[]>;
}
