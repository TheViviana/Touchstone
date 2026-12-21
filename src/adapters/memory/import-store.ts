import { attachmentPath, coveragePath } from '@kernel';
import type { CoverageReport, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { ImportRecord, ImportStore, RetainedOriginal } from '@ports';
import { sha256Hex } from '../sha256';

export type MemoryFile = string | Uint8Array;

export interface MemoryImportStoreOptions {
  sources?: Record<string, MemoryFile>;
}

export interface MemoryImportStore extends ImportStore {
  readonly originals: string[];
  records(): ImportRecord[];
  staging(noteId: string): Note | undefined;
  staged(): Note[];
  coverage(noteId: string): CoverageReport | undefined;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(value: MemoryFile): Uint8Array {
  return typeof value === 'string' ? encoder.encode(value) : value;
}

export function createMemoryImportStore(options: MemoryImportStoreOptions = {}): MemoryImportStore {
  const files = new Map<string, Uint8Array>(
    Object.entries(options.sources ?? {}).map(([path, value]) => [path, encode(value)]),
  );
  const originalPaths: string[] = [];
  const records: ImportRecord[] = [];
  const staged = new Map<string, Note>();
  const reports = new Map<string, CoverageReport>();

  return {
    get originals() {
      return [...originalPaths];
    },

    records() {
      return [...records];
    },

    staging(noteId) {
      return staged.get(noteId);
    },

    staged() {
      return [...staged.values()];
    },

    coverage(noteId) {
      return reports.get(noteId);
    },

    async retain({ sourcePath, extension }): Promise<RetainedOriginal> {
      const contents = files.get(sourcePath);
      if (contents === undefined) {
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `源文件不可读：${sourcePath}`);
      }
      const hash = await sha256Hex(contents);
      const path = `inbox/originals/${hash}${extension ? `.${extension}` : ''}`;
      const created = !files.has(path);
      if (created) {
        files.set(path, contents);
        originalPaths.push(path);
      }
      return { path, sha256: hash, created };
    },

    async readText(path) {
      const contents = files.get(path);
      if (contents === undefined) {
        throw new TouchstoneError('STATE_INVALID', `文件不存在：${path}`);
      }
      return decoder.decode(contents);
    },

    async readBytes(path) {
      const contents = files.get(path);
      if (contents === undefined) {
        throw new TouchstoneError('STATE_INVALID', `文件不存在：${path}`);
      }
      return new Uint8Array(contents);
    },

    async writeAttachment(asset) {
      const hash = await sha256Hex(asset.bytes);
      const path = attachmentPath({
        sha256: hash,
        name: asset.name,
        mediaType: asset.mediaType,
      });
      files.set(path, asset.bytes);
      return { path, sha256: hash };
    },

    async findRecordByHash(hash) {
      return records.find((record) => record.sha256 === hash) ?? null;
    },

    async writeRecord(record) {
      records.push(record);
    },

    async writeCoverage(report) {
      const path = coveragePath(report.noteId);
      files.set(path, encode(`${JSON.stringify(report, null, 2)}\n`));
      reports.set(report.noteId, report);
      return { path };
    },

    async writeStaging(note) {
      staged.set(note.id, note);
      return { hash: await sha256Hex(encoder.encode(note.body)) };
    },

    async readStaging(noteId) {
      return staged.get(noteId) ?? null;
    },

    async readCoverage(noteId) {
      return reports.get(noteId) ?? null;
    },
  };
}
