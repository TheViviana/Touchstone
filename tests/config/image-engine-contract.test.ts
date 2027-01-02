import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { settingsImportMessages } from '../../src/kernel/i18n/messages/settings-import';

/**
 * 配置字段五处同步契约（ADR 0083）：TS 端口、TS 适配器、Rust 结构/渲染/校验/保存与设置页文案。
 * 任一处漏改都会让界面保存或 Rust 读取出现分裂，这里直接读源码锁住。
 */
describe('image_engine 配置五处同步', () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

  test('TS 端口与适配器声明 imageEngine 且默认 builtin', () => {
    expect(read('src/ports/config.ts')).toContain('imageEngine');
    const adapter = read('src/adapters/tauri/config.ts');
    expect(adapter).toContain("imageEngine: 'builtin'");
    expect(adapter).toContain('image_engine: values.imageEngine');
    expect(adapter).toContain('normalizePdfEngineMode(raw.image_engine)');
  });

  test('Rust 结构、默认文本、环境变量覆盖、校验与保存均包含 image_engine', () => {
    const config = read('src-tauri/src/config.rs');
    expect(config).toContain('pub image_engine: String');
    expect(config).toContain('default_image_engine');
    expect(config).toContain('image_engine: default_image_engine()');
    expect(config).toContain('pub const IMAGE_ENGINES: [&str; 3] = ["builtin", "mineru", "auto"]');

    const render = read('src-tauri/src/config/render.rs');
    expect(render).toContain('image_engine = {}');
    expect(render).toContain('text(&config.image_engine)');
    expect(render).toContain('TOUCHSTONE_IMAGE_ENGINE');

    const validate = read('src-tauri/src/config/validate.rs');
    expect(validate).toContain('validate_image_engine');
    expect(validate).toContain('validate_image_engine(&config.image_engine)?');
    expect(validate).toContain('&mut config.image_engine');

    expect(read('src-tauri/src/config/files.rs')).toContain(
      'validate_image_engine(&config.image_engine)?',
    );
    expect(read('src-tauri/src/config_save.rs')).toContain('TOUCHSTONE_IMAGE_ENGINE');
  });

  test('设置页三语文案齐全', () => {
    for (const key of [
      'settings.import.imageEngineLabel',
      'settings.import.imageEngineAria',
      'settings.import.imageEngineBuiltin',
      'settings.import.imageEngineHint',
    ] as const) {
      const entry = settingsImportMessages[key];
      expect(entry).toHaveLength(3);
      expect(entry.every((text) => text.trim() !== '')).toBe(true);
    }
  });
});
