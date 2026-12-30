import { translate } from '@kernel';
import type { Locale } from '@kernel';
import { documentLocale } from '../i18n/current-locale';

/** 读取用户通过文件选择器选中的 .md 文本，兼容 Tauri WebView 与浏览器测试环境。 */
export function readTextFile(file: File, locale: Locale = documentLocale()): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(translate(locale, 'chat.readMd.failed')));
    reader.readAsText(file);
  });
}
