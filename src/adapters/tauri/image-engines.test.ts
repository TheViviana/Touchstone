import { expect, test, vi } from 'vitest';
import type { ImageParseEngine } from '@ports';
import { createTauriImageEngines } from './image-engines';

const builtin: ImageParseEngine = {
  id: 'vision',
  isAvailable: async () => ({ available: true, version: 'vision' }),
  parse: async () => {
    throw new Error('测试不解析');
  },
};

test('图片引擎默认 builtin，配置 auto/mineru 生效，枚举外回落 builtin', async () => {
  const fallback = createTauriImageEngines({ builtin, config: null });
  expect(fallback.selection.mode).toBe('builtin');
  expect(await fallback.ready).toEqual({ mode: 'builtin', mineruAvailable: false });
  expect(fallback.selection.mineru).toBeUndefined();

  const auto = createTauriImageEngines({ builtin, config: { image_engine: 'auto' } });
  expect(auto.selection.mode).toBe('builtin');
  expect(await auto.ready).toEqual({ mode: 'auto', mineruAvailable: false });
  expect(auto.selection.mode).toBe('auto');

  const mineru = createTauriImageEngines({ builtin, config: { image_engine: 'mineru' } });
  expect(await mineru.ready).toEqual({ mode: 'mineru', mineruAvailable: false });

  const invalid = createTauriImageEngines({ builtin, config: { image_engine: 'cloud' } });
  expect(await invalid.ready).toEqual({ mode: 'builtin', mineruAvailable: false });
});

test('注入外部图片引擎时随 selection 暴露', () => {
  const mineru: ImageParseEngine = {
    id: 'mineru',
    isAvailable: vi.fn(async () => ({ available: true })),
    parse: vi.fn(),
  };
  const bootstrap = createTauriImageEngines({ builtin, mineru, config: { image_engine: 'auto' } });
  expect(bootstrap.selection.mineru).toBe(mineru);
});
