import type { CoverageReport, Note } from '@kernel';

export interface ImportAsset {
  path: string;
  sha256: string;
  mediaType?: string;
}

export interface ImportInput {
  path: string;
  sha256: string;
  originalPath: string;
}

export interface ImportResult {
  title: string;
  markdown: string;
  assets: ImportAsset[];
  warnings: string[];
  parser: { id: string; version: string };
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown';
  supports(path: string): boolean;
  import(input: ImportInput): Promise<ImportResult>;
}

export interface ImporterRegistry {
  readonly list: readonly Importer[];
  find(path: string): Importer;
}

export interface ImportRecord {
  id: string;
  noteId: string;
  title: string;
  sha256: string;
  kind: Importer['kind'];
  originalPath: string;
  sourcePath: string;
  parser: { id: string; version: string };
  createdAt: string;
}

export interface RetainedOriginal {
  path: string;
  sha256: string;
  created: boolean;
}

export interface ImportStore {
  retain(input: { sourcePath: string; extension: string }): Promise<RetainedOriginal>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  findRecordByHash(sha256: string): Promise<ImportRecord | null>;
  writeRecord(record: ImportRecord): Promise<void>;
  writeStaging(note: Note): Promise<{ hash: string }>;
}

export interface Cleaner {
  readonly mode: 'fidelity' | 'clean';
  clean(input: {
    body: string;
    noteId: string;
    origin: 'import' | 'manual';
  }): Promise<CoverageReport>;
}
