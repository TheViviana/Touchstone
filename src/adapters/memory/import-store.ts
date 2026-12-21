import type { Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { ImportRecord, ImportStore, RetainedOriginal } from '@ports';

export type MemoryFile = string | Uint8Array;

export interface MemoryImportStoreOptions {
  sources?: Record<string, MemoryFile>;
}

export interface MemoryImportStore extends ImportStore {
  readonly originals: string[];
  records(): ImportRecord[];
  staging(noteId: string): Note | undefined;
  staged(): Note[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(value: MemoryFile): Uint8Array {
  return typeof value === 'string' ? encoder.encode(value) : value;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

export function createMemoryImportStore(options: MemoryImportStoreOptions = {}): MemoryImportStore {
  const files = new Map<string, Uint8Array>(
    Object.entries(options.sources ?? {}).map(([path, value]) => [path, encode(value)]),
  );
  const originalPaths: string[] = [];
  const records: ImportRecord[] = [];
  const staged = new Map<string, Note>();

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

    async retain({ sourcePath, extension }): Promise<RetainedOriginal> {
      const contents = files.get(sourcePath);
      if (contents === undefined) {
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `源文件不可读：${sourcePath}`);
      }
      const hash = await sha256(contents);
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

    async findRecordByHash(hash) {
      return records.find((record) => record.sha256 === hash) ?? null;
    },

    async writeRecord(record) {
      records.push(record);
    },

    async writeStaging(note) {
      staged.set(note.id, note);
      return { hash: await sha256(encoder.encode(note.body)) };
    },
  };
}
