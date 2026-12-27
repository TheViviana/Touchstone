import { describe, expect, test, vi } from 'vitest';
import { errorHelpHandler } from './error-help';

describe('errorHelpHandler', () => {
  test('注入外链打开器且错误码已知时跳到排障文档对应锚点', () => {
    const onOpenExternal = vi.fn();
    const handler = errorHelpHandler('FILE_READ_ONLY', onOpenExternal);
    expect(handler).toBeTypeOf('function');
    handler?.();
    expect(onOpenExternal).toHaveBeenCalledTimes(1);
    const url = onOpenExternal.mock.calls[0]?.[0] as string;
    expect(
      url.startsWith(
        'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#',
      ),
    ).toBe(true);
    expect(url.endsWith('#文件与工作区')).toBe(true);
  });

  test('未注入外链打开器或错误码未知时返回 undefined，不渲染死按钮', () => {
    expect(errorHelpHandler('FILE_READ_ONLY', undefined)).toBeUndefined();
    expect(errorHelpHandler('NOT_A_REAL_CODE', vi.fn())).toBeUndefined();
    expect(errorHelpHandler('', vi.fn())).toBeUndefined();
  });
});
