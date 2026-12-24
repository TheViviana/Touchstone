import { parseHTML } from 'linkedom';
import { expect, test } from 'vitest';
import {
  assetName,
  decodeDataUri,
  isAbsoluteUrl,
  mediaTypeOfPath,
  resolveImageSource,
} from './assets';

function imageOf(html: string): Element {
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  return document.querySelector('img')!;
}

test('mediaTypeOfPath 忽略查询串与锚点，未知后缀返回 undefined', () => {
  expect(mediaTypeOfPath('/a/b.PNG?x=1')).toBe('image/png');
  expect(mediaTypeOfPath('a.webp#frag')).toBe('image/webp');
  expect(mediaTypeOfPath('a.unknown')).toBeUndefined();
  expect(mediaTypeOfPath('')).toBeUndefined();
});

test('decodeDataUri 解码 base64 与 URI 编码，损坏载荷返回 null', () => {
  expect(decodeDataUri('data:image/png;base64,AAEC')).toEqual({
    bytes: new Uint8Array([0, 1, 2]),
    mediaType: 'image/png',
  });
  expect(decodeDataUri('data:,hello%20world')).toEqual({
    bytes: new TextEncoder().encode('hello world'),
    mediaType: undefined,
  });
  expect(decodeDataUri('data:image/svg+xml;charset=utf-8;base64,AAA=')).toMatchObject({
    mediaType: 'image/svg+xml',
  });
  expect(decodeDataUri('data:image/png;base64,***')).toBeNull();
  expect(decodeDataUri('data:text/plain,%E0%A4%A')).toBeNull();
  expect(decodeDataUri('not-a-data-uri')).toBeNull();
});

test('isAbsoluteUrl 识别协议与协议相对地址', () => {
  expect(isAbsoluteUrl('https://example.com/a.png')).toBe(true);
  expect(isAbsoluteUrl('//cdn.example.com/a.png')).toBe(true);
  expect(isAbsoluteUrl('data:image/png;base64,AA==')).toBe(true);
  expect(isAbsoluteUrl('images/a.png')).toBe(false);
});

test('resolveImageSource 依次回落到懒加载属性、srcset、data-srcset 与 picture/source', () => {
  expect(resolveImageSource(imageOf('<img src="/a.png" />'))).toBe('/a.png');
  expect(resolveImageSource(imageOf('<img src="  " data-src="/b.png" />'))).toBe('/b.png');
  expect(resolveImageSource(imageOf('<img data-original="/c.png" />'))).toBe('/c.png');
  expect(resolveImageSource(imageOf('<img srcset=" /d.png 2x, /e.png 1x " />'))).toBe('/d.png');
  expect(resolveImageSource(imageOf('<img srcset=" , " data-srcset="/f.png 1x" />'))).toBe(
    '/f.png',
  );
  expect(
    resolveImageSource(
      imageOf(
        '<picture><span><source srcset=" " /><source srcset="/g.png 1x" /></span><img /></picture>',
      ),
    ),
  ).toBe('/g.png');
  expect(resolveImageSource(imageOf('<picture><img /></picture>'))).toBe('');
  expect(resolveImageSource(imageOf('<img />'))).toBe('');
});

test('assetName 用序号和后缀命名导入图片', () => {
  expect(assetName(2, '/a/b.jpg', 'image/jpeg')).toBe('image-2.jpg');
  expect(assetName(1, '', 'image/png')).toBe('image-1.png');
});
