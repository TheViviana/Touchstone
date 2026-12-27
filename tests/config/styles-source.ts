import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const STYLES_DIR = join(process.cwd(), 'src/styles');
const MANIFEST = join(STYLES_DIR, 'app.css');

/**
 * 按 `src/styles/app.css` 的有序 `@import` 清单拼接全部样式切片（ADR 0065）。
 * 清单或任一切片缺失直接抛错，避免源码断言在空字符串上静默空转。
 */
export function readAppCss(): string {
  if (!existsSync(MANIFEST)) {
    throw new Error(`样式清单不存在：${MANIFEST}`);
  }
  const manifest = readFileSync(MANIFEST, 'utf8');
  const files = [...manifest.matchAll(/@import\s+['"]\.\/(.+?)['"];/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
  if (files.length === 0) {
    throw new Error('样式清单为空：src/styles/app.css 必须列出有序 @import');
  }
  const parts = files.map((file) => {
    const full = join(STYLES_DIR, file);
    if (!existsSync(full)) throw new Error(`样式切片不存在：${full}`);
    return readFileSync(full, 'utf8').replace(/\n$/, '');
  });
  return `${parts.join('\n\n')}\n`;
}
