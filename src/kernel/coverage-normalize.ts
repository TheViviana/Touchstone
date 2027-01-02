import type { CoverageBlockType, CoverageEngine } from './coverage';

/** 旧报告/坏负载里的引擎标识收敛：非法项忽略，不猜版本。 */
export function normalizeEngine(value: unknown): CoverageEngine | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const engine = value as Partial<CoverageEngine>;
  if (engine.id !== 'builtin' && engine.id !== 'mineru') return undefined;
  if (typeof engine.version !== 'string' || engine.version === '') return undefined;
  return typeof engine.mode === 'string' && engine.mode !== ''
    ? { id: engine.id, version: engine.version, mode: engine.mode }
    : { id: engine.id, version: engine.version };
}

const BLOCK_TYPE_KEYS: readonly CoverageBlockType[] = [
  'text',
  'heading',
  'table',
  'image',
  'formula',
  'header',
  'footer',
  'unknown',
];

export function normalizeBlockTypes(
  value: unknown,
): Partial<Record<CoverageBlockType, number>> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const output: Partial<Record<CoverageBlockType, number>> = {};
  for (const key of BLOCK_TYPE_KEYS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      output[key] = Math.floor(raw);
    }
  }
  return Object.keys(output).length > 0 ? output : null;
}
