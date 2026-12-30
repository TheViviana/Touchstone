import { expect, test } from 'vitest';
import { ERROR_CODES } from './error-codes.generated';
import { describeError, ERROR_HELP_BASE_URL, errorHelpUrl, redactHomePath } from './error-guidance';

test('每个错误码都有非空人话文案且不直接回显错误码', () => {
  for (const code of ERROR_CODES) {
    const guidance = describeError(code);
    expect(guidance.message.trim().length, code).toBeGreaterThan(0);
    expect(guidance.message, code).not.toBe(code);
  }
});

test('每个错误码都有非空排障锚点且帮助链接前缀固定', () => {
  for (const code of ERROR_CODES) {
    const guidance = describeError(code);
    expect(guidance.docAnchor.trim().length, code).toBeGreaterThan(0);
    expect(guidance.docAnchor, code).not.toContain('#');
    expect(errorHelpUrl(code), code).toBe(`${ERROR_HELP_BASE_URL}#${guidance.docAnchor}`);
  }
  expect(errorHelpUrl('FILE_READ_ONLY')).toBe(
    'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#文件与工作区',
  );
});

test('文件/配置/网络类错误给出动作文案', () => {
  expect(describeError('FILE_READ_ONLY')).toEqual({
    message: '文件或目录只读',
    actionLabel: '打开所在文件夹',
    docAnchor: '文件与工作区',
  });
  expect(describeError('DISK_FULL')).toEqual({
    message: '磁盘空间不足',
    actionLabel: '清理磁盘后重试',
    docAnchor: '文件与工作区',
  });
  expect(describeError('FILE_PLACEHOLDER')).toEqual({
    message: '文件尚未从 iCloud 下载',
    actionLabel: '在访达中下载',
    docAnchor: '文件与工作区',
  });
  expect(describeError('CONFIG_INVALID').actionLabel).toBeTruthy();
  expect(describeError('HTTP_TIMEOUT').actionLabel).toBeTruthy();
});

test('详情脱敏把主目录前缀替换为 <home>，保留相对信息', () => {
  expect(redactHomePath('打开 /Users/alice/Documents/vault/a.md 失败')).toBe(
    '打开 <home>/Documents/vault/a.md 失败',
  );
  expect(redactHomePath('/home/bob/file.txt')).toBe('<home>/file.txt');
  expect(redactHomePath('无路径文本')).toBe('无路径文本');
  expect(redactHomePath('/Users/alice 与 /Users/bob')).toBe('<home> 与 <home>');
});

test('三语覆盖：每个错误码都有非空三语文案，英文非中文且与简体不同', () => {
  for (const code of ERROR_CODES) {
    const hans = describeError(code, 'zh-Hans');
    const hant = describeError(code, 'zh-Hant');
    const en = describeError(code, 'en');

    expect(hans.message.trim().length, code).toBeGreaterThan(0);
    expect(hant.message.trim().length, code).toBeGreaterThan(0);
    expect(en.message.trim().length, code).toBeGreaterThan(0);
    expect(en.message, code).not.toBe(hans.message);
    expect(en.message, code).not.toMatch(/[\u4e00-\u9fff]/);
    // CANCELLED 的「操作已取消」繁简同形，其余错误码的繁体主文案必须与简体不同。
    if (code !== 'CANCELLED') expect(hant.message, code).not.toBe(hans.message);

    if (hans.actionLabel !== undefined) {
      expect(hant.actionLabel?.trim().length, code).toBeGreaterThan(0);
      expect(en.actionLabel?.trim().length, code).toBeGreaterThan(0);
      expect(en.actionLabel, code).not.toBe(hans.actionLabel);
      expect(en.actionLabel, code).not.toMatch(/[\u4e00-\u9fff]/);
    }
  }
});

test('三语切换不改变排障锚点与帮助链接', () => {
  for (const code of ERROR_CODES) {
    expect(describeError(code, 'zh-Hant').docAnchor, code).toBe(describeError(code).docAnchor);
    expect(describeError(code, 'en').docAnchor, code).toBe(describeError(code).docAnchor);
    expect(errorHelpUrl(code), code).toBe(
      `${ERROR_HELP_BASE_URL}#${describeError(code, 'en').docAnchor}`,
    );
    expect(describeError(code, 'en').actionLabel === undefined).toBe(
      describeError(code).actionLabel === undefined,
    );
  }
});
