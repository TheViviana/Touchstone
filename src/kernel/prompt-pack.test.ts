import { expect, test } from 'vitest';
import { TouchstoneError } from './errors';
import { translate } from './i18n';
import {
  DEFAULT_PROMPT_PACK_YAML,
  defaultPromptPackYaml,
  isValidPromptPackId,
  parsePromptPackYaml,
  promptPackPath,
  renderPromptMessages,
  renderPromptPackYaml,
  validatePromptPackYaml,
} from './prompt-pack';

test('默认提示词包模板可通过校验并往返序列化', () => {
  const pack = parsePromptPackYaml(DEFAULT_PROMPT_PACK_YAML);
  expect(pack.id).toBe('rewrite');
  expect(pack.version).toBe(1);
  expect(validatePromptPackYaml(renderPromptPackYaml(pack)).pack).toEqual(pack);
});

test('支持单双引号、行内注释与折叠块标量', () => {
  const yaml = [
    '# 顶部注释',
    'id: polish',
    "name: '英文编辑'",
    'description: "保留 Markdown 结构"',
    'version: 2',
    'model: qwen3',
    'temperature: 0.4',
    'system: >-',
    '  第一行',
    '  第二行',
    '',
    '  第三段',
    'user_template: |',
    '  要求：{{ instruction }}',
    '  {{content}}',
  ].join('\n');
  const pack = parsePromptPackYaml(yaml);
  expect(pack).toMatchObject({
    id: 'polish',
    name: '英文编辑',
    description: '保留 Markdown 结构',
    version: 2,
    model: 'qwen3',
    temperature: 0.4,
    system: '第一行 第二行\n\n第三段',
  });
  expect(pack.userTemplate).toBe('要求：{{ instruction }}\n{{content}}\n');
});

test('空 description 与无可选字段时也能校验通过', () => {
  const yaml = [
    'id: short',
    'description:',
    'name: 简洁',
    'system: 你是编辑',
    'user_template: 改：{{content}}',
  ].join('\n');
  const result = validatePromptPackYaml(yaml);
  expect(result.ok).toBe(true);
  expect(result.pack).toMatchObject({ description: '', version: 1, name: '简洁' });
});

test('非法 YAML 逐条给出可读错误', () => {
  const yaml = [
    'id: Bad_ID',
    'name: "未闭合',
    'unknown: x',
    'system: |-',
    '  你只能输出 {{other}}',
    'user_template: 没有正文占位符',
    'version: 0',
    'temperature: 3',
    '  surprising',
    'not-a-key',
  ].join('\n');
  const result = validatePromptPackYaml(yaml);
  expect(result.ok).toBe(false);
  expect(result.pack).toBeNull();
  expect(result.errors.join('\n')).toContain('不支持的字段：unknown');
  expect(result.errors.join('\n')).toContain('id 只能包含');
  expect(result.errors.join('\n')).toContain('未知占位符：{{other}}');
  expect(result.errors.join('\n')).toContain('{{content}}');
  expect(result.errors.join('\n')).toContain('version 必须是正整数');
  expect(result.errors.join('\n')).toContain('temperature 必须在 0 到 2 之间');
  expect(result.errors.join('\n')).toContain('不属于任何字段');
  expect(result.errors.join('\n')).toContain('不是合法的「键: 值」');
});

test('重复字段、块标记错误与空内容返回错误', () => {
  expect(validatePromptPackYaml('').errors).toEqual(['提示词包内容为空']);
  const result = validatePromptPackYaml(
    ['id: a', 'id: b', 'system: |x', 'user_template: x {{content}}'].join('\n'),
  );
  expect(result.errors.join('\n')).toContain('字段重复：id');
  expect(result.errors.join('\n')).toContain('块标量标记非法');
  expect(result.errors.join('\n')).toContain('缺少必填字段：name');
  expect(result.errors.join('\n')).toContain('缺少必填字段：system');
});

test('system 不允许出现 content 占位符，且空块标量视为缺失', () => {
  const yaml = [
    'id: block',
    'name: 块',
    'system: |-',
    '  {{content}}',
    'user_template: |-',
    '  正文：{{content}}',
  ].join('\n');
  const result = validatePromptPackYaml(yaml);
  expect(result.ok).toBe(false);
  expect(result.errors.join('\n')).toContain('system 不能包含 {{content}} 占位符');
  const empty = validatePromptPackYaml(
    ['id: empty', 'name: 空', 'system: |-', 'user_template: X {{content}}'].join('\n'),
  );
  expect(empty.errors).toContain('缺少必填字段：system');
});

test('解析失败抛 STATE_INVALID 并带错误详情', () => {
  expect(() => parsePromptPackYaml('id: X')).toThrow(TouchstoneError);
  try {
    parsePromptPackYaml('id: X');
  } catch (error) {
    expect((error as TouchstoneError).code).toBe('STATE_INVALID');
    expect((error as TouchstoneError).message).toContain('提示词包校验失败');
  }
});

test('模板替换只消费 content 与 instruction 两个占位符', () => {
  const pack = parsePromptPackYaml(DEFAULT_PROMPT_PACK_YAML);
  const messages = renderPromptMessages(pack, '# 标题\n\n正文', '更短');
  expect(messages.system).toContain('中文编辑');
  expect(messages.user).toContain('写作要求：更短');
  expect(messages.user).toContain('# 标题');
  expect(() => renderPromptMessages(pack, '   ')).toThrow('Content is empty');
});

test('路径守卫只接受合法 id，序列化会引用特殊字符', () => {
  expect(promptPackPath('rewrite-tight')).toBe('prompts/rewrite-tight.yaml');
  expect(isValidPromptPackId('rewrite')).toBe(true);
  expect(isValidPromptPackId('../escape')).toBe(false);
  expect(() => promptPackPath('../escape')).toThrow(TouchstoneError);
  const rendered = renderPromptPackYaml({
    id: 'quoted',
    name: '含: 冒号',
    description: '带 # 号',
    version: 1,
    system: '  缩进内容',
    userTemplate: '{{content}}',
  });
  expect(rendered).toContain('name: "含: 冒号"');
  expect(rendered).toContain('description: "带 # 号"');
  expect(parsePromptPackYaml(rendered).system).toBe('  缩进内容');
});

test('块标量可以写在字段的下一行，折叠块保留缩进续行，单引号支持转义', () => {
  const yaml = [
    'id: next-line',
    "name: 'it''s ok'",
    'description: >-',
    '  甲',
    '    乙',
    'system:',
    '',
    '  |-',
    '    你是编辑',
    'user_template:',
    '  |',
    '  改 {{content}}',
  ].join('\n');
  const pack = parsePromptPackYaml(yaml);
  expect(pack).toMatchObject({
    id: 'next-line',
    name: "it's ok",
    description: '甲\n  乙',
    system: '你是编辑',
    userTemplate: '改 {{content}}\n',
  });
});

test('非法双引号转义、未闭合单引号与非块字段空值都按校验错误处理', () => {
  const bad = parsePromptPackYaml;
  expect(() =>
    bad(
      ['id: bad-quote', 'name: "a \\x"', 'system: 编辑', 'user_template: 改 {{content}}'].join(
        '\n',
      ),
    ),
  ).toThrow(/引号未闭合或转义非法/);
  expect(() =>
    bad(
      ['id: bad-single', "name: 'abc", 'system: 编辑', 'user_template: 改 {{content}}'].join('\n'),
    ),
  ).toThrow(/引号未闭合或转义非法/);
  const missing = validatePromptPackYaml(
    ['id: a', 'name: 名称', 'system:', 'user_template: 改 {{content}}'].join('\n'),
  );
  expect(missing.ok).toBe(false);
  expect(missing.errors).toContain('缺少必填字段：system');
});

test('序列化空描述与带换行内容时仍能往返', () => {
  const pack = {
    id: 'roundtrip',
    name: '安全名称',
    description: '',
    version: 1,
    system: '第一行\n\n第二行',
    userTemplate: '{{content}}',
  };
  const yaml = renderPromptPackYaml(pack);
  expect(yaml).toContain('description: ""');
  expect(parsePromptPackYaml(yaml)).toEqual(pack);
});

test('默认提示词包 YAML 三语：简体字节等于常量，繁体与英文可解析校验', () => {
  expect(defaultPromptPackYaml()).toBe(DEFAULT_PROMPT_PACK_YAML);
  expect(defaultPromptPackYaml('zh-Hans')).toBe(DEFAULT_PROMPT_PACK_YAML);
  const zhHansPack = parsePromptPackYaml(DEFAULT_PROMPT_PACK_YAML);
  expect(translate('zh-Hans', 'promptPack.default.name')).toBe(zhHansPack.name);
  expect(translate('zh-Hans', 'promptPack.default.description')).toBe(zhHansPack.description);
  expect(translate('zh-Hans', 'promptPack.default.system')).toBe(zhHansPack.system);
  expect(translate('zh-Hans', 'promptPack.default.userTemplate')).toBe(zhHansPack.userTemplate);

  const zhHantYaml = defaultPromptPackYaml('zh-Hant');
  expect(zhHantYaml).not.toBe(DEFAULT_PROMPT_PACK_YAML);
  const zhHant = parsePromptPackYaml(zhHantYaml, 'zh-Hant');
  expect(zhHant).toMatchObject({ id: 'rewrite', name: '精簡改寫', version: 1 });
  expect(zhHant.description).toBe('保留原意，壓縮冗詞，讓段落更適合直接閱讀。');
  expect(zhHant.system).toContain('嚴謹的中文編輯');
  expect(zhHant.userTemplate).toContain('寫作要求：{{instruction}}');
  expect(zhHant.userTemplate).toContain('{{content}}');
  expect(validatePromptPackYaml(zhHantYaml, 'zh-Hant').ok).toBe(true);

  const enYaml = defaultPromptPackYaml('en');
  const en = parsePromptPackYaml(enYaml, 'en');
  expect(en).toMatchObject({ id: 'rewrite', name: 'Concise Rewrite', version: 1 });
  expect(en.description).toContain('Preserve the original meaning');
  expect(en.system).toContain('rigorous editor');
  expect(en.userTemplate).toContain('Writing requirements: {{instruction}}');
  expect(en.userTemplate).toContain('{{content}}');
  expect(validatePromptPackYaml(enYaml, 'en').ok).toBe(true);
  expect(en.name).not.toContain('|');
  expect(en.description).not.toContain('|');
  expect(en.system).not.toContain('|');
  expect(en.userTemplate).not.toContain('|');
  expect(renderPromptMessages(en, '# 標題\n\n正文', 'shorter').user).toContain('# 標題');
});

test('校验错误按 locale 输出：英文 / 繁体 / 简体逐字不变', () => {
  expect(validatePromptPackYaml('', 'en').errors).toEqual(['Prompt pack content is empty']);
  expect(validatePromptPackYaml('', 'zh-Hant').errors).toEqual(['提示詞包內容為空']);
  expect(validatePromptPackYaml('', 'zh-Hans').errors).toEqual(['提示词包内容为空']);

  const yaml = [
    'id: Bad_ID',
    'name: "未闭合',
    'unknown: x',
    'system: |-',
    '  你只能输出 {{other}}',
    'user_template: 没有正文占位符',
    'version: 0',
    'temperature: 3',
    '  surprising',
    'not-a-key',
  ].join('\n');
  const en = validatePromptPackYaml(yaml, 'en');
  expect(en.ok).toBe(false);
  expect(en.pack).toBeNull();
  const enText = en.errors.join('\n');
  expect(enText).toContain('Unsupported field: unknown');
  expect(enText).toContain('id may contain only lowercase letters');
  expect(enText).toContain('system contains an unknown placeholder: {{other}}');
  expect(enText).toContain('user_template must include the {{content}} placeholder');
  expect(enText).toContain('version must be a positive integer');
  expect(enText).toContain('temperature must be between 0 and 2');
  expect(enText).toContain('is indented but does not belong to any field');
  expect(enText).toContain('is not a valid "key: value" pair');
  expect(enText).toContain('has an unclosed quote or an invalid escape');

  const zhHant = validatePromptPackYaml(yaml, 'zh-Hant').errors.join('\n');
  expect(zhHant).toContain('不支援的欄位：unknown');
  expect(zhHant).toContain('id 只能包含小寫字母');
  expect(zhHant).toContain('system 含未知佔位符：{{other}}');
  expect(zhHant).toContain('user_template 必須包含 {{content}} 佔位符');
  expect(zhHant).toContain('version 必須是正整數');
  expect(zhHant).toContain('temperature 必須在 0 到 2 之間');
  expect(zhHant).toContain('縮排不屬於任何欄位');
  expect(zhHant).toContain('不是合法的「鍵: 值」');

  const zhHans = validatePromptPackYaml(yaml, 'zh-Hans').errors.join('\n');
  expect(zhHans).toContain('不支持的字段：unknown');
  expect(zhHans).toContain('未知占位符：{{other}}');
  expect(zhHans).toContain('id 只能包含');
});

test('解析失败与路径守卫错误按 locale 本地化', () => {
  expect(() => parsePromptPackYaml('id: X', 'en')).toThrow(
    /Prompt pack validation failed: .*Missing required field: name/,
  );
  expect(() => parsePromptPackYaml('id: X', 'zh-Hant')).toThrow(/提示詞包校驗失敗：/);
  expect(() => parsePromptPackYaml('id: X')).toThrow('提示词包校验失败：');
  expect(() => promptPackPath('../escape', 'en')).toThrow('Invalid prompt pack id: ../escape');
  expect(() => promptPackPath('../escape', 'zh-Hant')).toThrow('提示詞包 id 非法：../escape');
  expect(() => promptPackPath('../escape', 'zh-Hans')).toThrow('提示词包 id 非法：../escape');
});
