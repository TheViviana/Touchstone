export interface CoverageReport {
  noteId: string;
  mode: 'fidelity' | 'clean';
  origin: 'import' | 'manual';
  source: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  output: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  ratios: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  removedBlocks: {
    kind: string;
    text: string;
    sourceOffset: [number, number];
    reason: string;
  }[];
  warnings: string[];
  verdict: 'pass' | 'fail' | 'needs-confirmation';
}
