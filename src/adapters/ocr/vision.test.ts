import { expect, test, vi } from 'vitest';
import type { InvokeFn } from '../tauri/fs';
import { createVisionOcr, parseOcrPageResult } from './vision';

const VALID = {
  width: 1200.4,
  height: 1600.6,
  lines: [
    {
      text: '  备份策略  ',
      confidence: 1.2,
      bbox: [-0.1, 0.1, 0.5, 0.2],
    },
    { text: '正文', confidence: 0.8, bbox: [0.1, 0.3, 0.9, 0.4] },
  ],
};

test('parseOcrPageResult 解析并收敛坐标与置信度', () => {
  const parsed = parseOcrPageResult(VALID);
  expect(parsed).toEqual({
    width: 1200,
    height: 1601,
    lines: [
      { text: '备份策略', confidence: 1, bbox: [0, 0.1, 0.5, 0.2] },
      { text: '正文', confidence: 0.8, bbox: [0.1, 0.3, 0.9, 0.4] },
    ],
  });
});

test('parseOcrPageResult 拒绝坏负载', () => {
  expect(() => parseOcrPageResult(null)).toThrow(/invalid response/);
  expect(() => parseOcrPageResult({ width: 0, height: 10, lines: [] })).toThrow(
    /invalid image dimensions/,
  );
  expect(() => parseOcrPageResult({ width: 10, height: 10, lines: 'x' })).toThrow(
    /invalid line list/,
  );
  expect(() =>
    parseOcrPageResult({ width: 10, height: 10, lines: [{ text: '', confidence: 1, bbox: [] }] }),
  ).toThrow(/invalid text line/);
  expect(() =>
    parseOcrPageResult({
      width: 10,
      height: 10,
      lines: [{ text: 'a', confidence: 'high', bbox: [0, 0, 1, 1] }],
    }),
  ).toThrow(/invalid text line/);
  expect(() =>
    parseOcrPageResult({
      width: 10,
      height: 10,
      lines: [{ text: 'a', confidence: 1, bbox: [0, 0, 1, Number.NaN] }],
    }),
  ).toThrow(/invalid text line/);
});

test('createVisionOcr 调用 ocr_image 并传工作区相对路径', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke: InvokeFn = async (command, args) => {
    calls.push({ command, ...(args ? { args } : {}) });
    return VALID;
  };
  const ocr = createVisionOcr({ invoke });
  expect(ocr.id).toBe('vision');

  const result = await ocr.recognize({ path: 'inbox/originals/a.png', timeoutMs: 5000 });

  expect(result.lines).toHaveLength(2);
  expect(calls).toEqual([{ command: 'ocr_image', args: { path: 'inbox/originals/a.png' } }]);
});

test('createVisionOcr 把 IPC 失败映射为 TouchstoneError', async () => {
  const failing: InvokeFn = vi.fn(async () => {
    throw { code: 'FILE_ESCAPE', message: '越界' };
  });
  const ocr = createVisionOcr({ invoke: failing });
  await expect(ocr.recognize({ path: 'notes/a.png' })).rejects.toMatchObject({
    code: 'FILE_ESCAPE',
    message: '越界',
  });

  const broken: InvokeFn = async () => ({});
  await expect(
    createVisionOcr({ invoke: broken }).recognize({ path: 'x.png' }),
  ).rejects.toMatchObject({ code: 'OCR_UNAVAILABLE' });

  const plainError: InvokeFn = async () => {
    throw new Error('boom');
  };
  await expect(
    createVisionOcr({ invoke: plainError }).recognize({ path: 'x.png' }),
  ).rejects.toMatchObject({ code: 'OCR_UNAVAILABLE', message: 'boom' });
});
