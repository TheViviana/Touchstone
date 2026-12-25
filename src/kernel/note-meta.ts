import { z } from 'zod';
import { TouchstoneError } from './errors';

export const NOTE_STATUSES = ['draft', 'cleaned', 'reviewed', 'published', 'withdrawn'] as const;
export const VERDICTS = ['supported', 'refuted', 'open'] as const;
export const SOURCE_KINDS = ['pdf', 'html', 'epub', 'markdown', 'manual'] as const;
export const CLEANING_MODES = ['fidelity', 'clean'] as const;

export type NoteStatus = (typeof NOTE_STATUSES)[number];
export type Verdict = (typeof VERDICTS)[number];
export type SourceKind = (typeof SOURCE_KINDS)[number];
export type CleaningMode = (typeof CLEANING_MODES)[number];

const isoDateTime = z.iso.datetime({ offset: true });

const sourceSchema = z
  .object({
    kind: z.enum(SOURCE_KINDS),
    path: z.string(),
    sha256: z.string(),
    importedAt: isoDateTime,
  })
  .strict();

const cleaningSchema = z
  .object({
    mode: z.enum(CLEANING_MODES),
    report: z.string().nullable(),
    coverage: z.number().min(0).max(1).nullable(),
  })
  .strict();

const ragSchema = z
  .object({
    docId: z.string().nullable(),
    publishedTitle: z.string().nullable(),
    publishedAt: isoDateTime.nullable(),
    contentHash: z.string().nullable(),
    workspace: z.string(),
  })
  .strict();

/**
 * frontmatter 的唯一契约：全字段必填、枚举受限、不接受的字段直接报错。
 * `cleaning.report` / `cleaning.coverage` 为 null 表示"尚未测量"，不以 0 冒充。
 */
export const noteMetaSchema = z
  .object({
    id: z.string().min(1),
    title: z.string(),
    status: z.enum(NOTE_STATUSES),
    verdict: z.enum(VERDICTS),
    tags: z.array(z.string()),
    /** 用户手写的文章简介；缺省时右栏按正文自动摘要，旧笔记没有该字段仍可解析。 */
    summary: z.string().optional(),
    source: sourceSchema,
    cleaning: cleaningSchema,
    rag: ragSchema,
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
  .strict();

export type NoteMeta = z.infer<typeof noteMetaSchema>;

export function parseNoteMeta(value: unknown): NoteMeta {
  const result = noteMetaSchema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const path = issue && issue.path.length > 0 ? issue.path.join('.') : '(root)';
  throw new TouchstoneError(
    'STATE_INVALID',
    `frontmatter 校验失败：${path} ${issue?.message ?? '未知错误'}`,
  );
}
