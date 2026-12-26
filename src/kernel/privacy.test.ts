import { expect, test } from 'vitest';
import { emptyPrivacyCounts, mergePrivacyCounts, redactJsonValue, redactText } from './privacy';

test('redactText 按固定占位符遮蔽邮箱、手机号、IPv4 与密钥形态串', () => {
  const input =
    '联系人 zero@example.com，手机 +86 138-0013-8000 备用 13900139000，IP 192.168.1.20，' +
    'token sk-abcdefghijklmnop1234 与 AKIAABCDEFGHIJKLMNOP';
  const result = redactText(input);
  expect(result.text).toBe(
    '联系人 [邮箱]，手机 [手机号] 备用 [手机号]，IP [IPv4]，' + 'token [密钥] 与 [密钥]',
  );
  expect(result.counts).toEqual({ email: 1, phone: 2, ipv4: 1, secret: 2 });
  expect(result.total).toBe(6);
});

test('空串、无敏感内容与非法 IPv4 不误伤', () => {
  expect(redactText('')).toEqual({
    text: '',
    counts: emptyPrivacyCounts(),
    total: 0,
  });
  const plain = redactText('版本 1.2.3，编号 12345，普通文本。');
  expect(plain.text).toBe('版本 1.2.3，编号 12345，普通文本。');
  expect(plain.total).toBe(0);
});

test('PEM 私钥块与 Bearer 令牌整体替换为 [密钥]', () => {
  const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAK\n-----END RSA PRIVATE KEY-----';
  expect(redactText(pem).text).toBe('[密钥]');
  const bearer = redactText('Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345');
  expect(bearer.text).toBe('Authorization: [密钥]');
  expect(bearer.counts.secret).toBe(1);
});

test('redactJsonValue 只改字符串值并保留结构、数字与布尔值', () => {
  const input = {
    model: 'demo',
    messages: [{ role: 'user', content: '发给 a@b.com 或 13800138000' }],
    temperature: 0.2,
    stream: true,
    nested: [null, 42, { key: 'sk-1234567890abcdef' }],
  };
  const result = redactJsonValue(input);
  expect(result.value).toEqual({
    model: 'demo',
    messages: [{ role: 'user', content: '发给 [邮箱] 或 [手机号]' }],
    temperature: 0.2,
    stream: true,
    nested: [null, 42, { key: '[密钥]' }],
  });
  expect(result.total).toBe(3);
  // 不共享输入引用
  expect(result.value).not.toBe(input);
  expect((input.messages[0] as { content: string }).content).toContain('a@b.com');
});

test('mergePrivacyCounts 累加各类计数并返回目标对象', () => {
  const target = emptyPrivacyCounts();
  const merged = mergePrivacyCounts(target, { email: 1, phone: 2, ipv4: 3, secret: 4 });
  expect(merged).toBe(target);
  expect(target).toEqual({ email: 1, phone: 2, ipv4: 3, secret: 4 });
});
