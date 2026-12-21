import type { CoverageReport } from '@kernel';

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
  body: string;
  assets: ImportAsset[];
  warnings: string[];
  parserVersion: string;
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown';
  supports(path: string): boolean;
  import(input: ImportInput): Promise<ImportResult>;
}

export interface Cleaner {
  readonly mode: 'fidelity' | 'clean';
  clean(input: {
    body: string;
    noteId: string;
    origin: 'import' | 'manual';
  }): Promise<CoverageReport>;
}
