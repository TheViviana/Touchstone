import { expect, test } from 'vitest';
import {
  MAX_SUMMARY_CHARS,
  PANORAMA_VERSION,
  assertProjectId,
  buildPanoramaSnapshot,
  diffPanorama,
  isSafeProjectId,
  nodeIdOf,
  panoramaPaths,
  parsePanoramaInference,
  parsePanoramaSnapshot,
  renderPanoramaMarkdown,
  serializePanoramaSnapshot,
  summarizeBody,
  type PanoramaSnapshot,
  type PanoramaSourceNote,
} from './panorama';

const NOTES: PanoramaSourceNote[] = [
  {
    noteId: 'note-a',
    title: 'Alpha',
    tags: ['git', 'git'],
    body: '## 标题\n\n第一段摘要，含 **加粗** 与 [链接](https://example.com)。\n\n[[Beta|贝塔]] 见正文。',
  },
  { noteId: 'note-b', title: 'Beta', tags: ['rust'], body: 'Beta 正文。' },
];

function snapshot(overrides: Partial<PanoramaSnapshot> = {}): PanoramaSnapshot {
  return buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: NOTES,
    ...overrides,
  });
}

test('摘要取首个可读段落并截断，跳过标题与代码', () => {
  expect(summarizeBody('# 标题\n\n> 引用 **重点** 和 `code`')).toBe('引用 重点 和');
  expect(summarizeBody('```ts\nconst a = 1;\n```\n\n第二段')).toBe('第二段');
  expect(summarizeBody('长'.repeat(MAX_SUMMARY_CHARS + 10))).toBe(
    `${'长'.repeat(MAX_SUMMARY_CHARS)}…`,
  );
  expect(summarizeBody('---\n### 只有标题')).toBe('');
});

test('项目 ID 只接受小写字母数字与连字符，路径固定落在 projects/<id>/', () => {
  expect(isSafeProjectId('default')).toBe(true);
  expect(isSafeProjectId('proj-2')).toBe(true);
  expect(isSafeProjectId('../escape')).toBe(false);
  expect(isSafeProjectId('Upper')).toBe(false);
  expect(isSafeProjectId('')).toBe(false);
  expect(isSafeProjectId('a'.repeat(49))).toBe(false);
  expect(() => assertProjectId('bad id')).toThrow('Invalid project id');
  expect(panoramaPaths('proj-1')).toEqual({
    json: 'projects/proj-1/panorama.json',
    markdown: 'projects/proj-1/panorama.md',
  });
});

test('事实节点全部带 note_id，双链生成事实边，模型推断与事实分开标注', () => {
  const built = buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: NOTES,
    modelUsed: true,
    inference: {
      statements: [
        { text: 'Alpha 与 Beta 讨论同一主题', noteIds: ['note-a', 'note-b', 'note-missing'] },
        { text: '缺少引用的推断', noteIds: ['note-missing'] },
      ],
      relations: [
        { fromNoteId: 'note-a', toNoteId: 'note-b', label: '相关' },
        { fromNoteId: 'note-a', toNoteId: 'note-missing', label: '未知' },
        { fromNoteId: 'note-a', toNoteId: 'note-a', label: '自环' },
      ],
    },
  });

  expect(built.version).toBe(PANORAMA_VERSION);
  expect(built.nodes.map((node) => node.noteId)).toEqual(['note-a', 'note-b']);
  expect(built.nodes.every((node) => node.noteId !== '' && node.origin === 'fact')).toBe(true);
  expect(built.nodes[0]).toMatchObject({
    id: nodeIdOf('note-a'),
    title: 'Alpha',
    tags: ['git'],
    summary: '第一段摘要，含 加粗 与 链接。',
  });
  expect(built.edges).toEqual([
    {
      id: 'note:note-a->note:note-b:wiki-link',
      from: 'note:note-a',
      to: 'note:note-b',
      kind: 'wiki-link',
      origin: 'fact',
      label: '双链',
    },
    {
      id: 'note:note-a->note:note-b:inferred',
      from: 'note:note-a',
      to: 'note:note-b',
      kind: 'inferred',
      origin: 'inferred',
      label: '相关',
    },
  ]);
  expect(built.inferences).toEqual([
    {
      text: 'Alpha 与 Beta 讨论同一主题',
      noteIds: ['note-a', 'note-b'],
      origin: 'inferred',
    },
  ]);
  expect(built.warnings).toEqual([
    '推断陈述缺少有效 note_id，已忽略：缺少引用的推断',
    '推断关系引用了未知笔记，已忽略：note-a -> note-missing',
    '推断关系引用了未知笔记，已忽略：note-a -> note-a',
  ]);
});

test('未启用模型时 modelUsed 为 false 且无推断', () => {
  const built = snapshot();
  expect(built.modelUsed).toBe(false);
  expect(built.inferences).toEqual([]);
  expect(built.edges.every((edge) => edge.origin === 'fact')).toBe(true);
});

test('解析模型输出：容错围栏、跳过非法条目、整体非法抛错', () => {
  expect(
    parsePanoramaInference(
      '```json\n{"statements":[{"text":"推断一","noteIds":["note-a","note-b"]},{"text":"","noteIds":[]}],"relations":[{"fromNoteId":"note-a","toNoteId":"note-b"}]}\n```',
    ),
  ).toEqual({
    input: {
      statements: [{ text: '推断一', noteIds: ['note-a', 'note-b'] }],
      relations: [{ fromNoteId: 'note-a', toNoteId: 'note-b', label: '推断关联' }],
    },
    warnings: ['模型输出存在缺少 text 或 noteIds 的推断陈述，已忽略'],
  });
  expect(parsePanoramaInference('{"statements":"bad","relations":[{"fromNoteId":""}]}')).toEqual({
    input: { statements: [], relations: [] },
    warnings: [
      '模型输出 statements 不是数组，已忽略',
      '模型输出存在缺少节点引用的推断关系，已忽略',
    ],
  });
  expect(() => parsePanoramaInference('不是 JSON')).toThrow('Model output is not valid JSON');
  expect(() => parsePanoramaInference('[]')).toThrow('Model output is not a JSON object');
});

test('渲染全景文档：mermaid 结构图、事实章节与推断章节分开、逐条带 note_id', () => {
  const built = buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: NOTES,
    modelUsed: true,
    inference: {
      statements: [{ text: '两篇相关', noteIds: ['note-a', 'note-b'] }],
      relations: [{ fromNoteId: 'note-a', toNoteId: 'note-b', label: '补充"说明"' }],
    },
  });
  const markdown = renderPanoramaMarkdown(built);
  expect(markdown).toContain('# 项目全景：default');
  expect(markdown).toContain('```mermaid');
  expect(markdown).toContain('n_note-a -->|双链| n_note-b');
  expect(markdown).toContain("n_note-a -.->|推断：补充'说明'| n_note-b");
  expect(markdown).toContain('## 知识库事实');
  expect(markdown).toContain('- note_id：`note-a`');
  expect(markdown).toContain('## 模型推断（非知识库事实）');
  expect(markdown).toContain('- [推断] 两篇相关（note_id：`note-a`、`note-b`）');
  expect(markdown).toContain(
    '- [推断关系] note-a → note-b：补充"说明"（note_id：`note-a`、`note-b`）',
  );

  const factsOnly = renderPanoramaMarkdown(snapshot());
  expect(factsOnly).toContain('未启用模型推断，以上全部为知识库事实。');
  const empty = renderPanoramaMarkdown(
    buildPanoramaSnapshot({
      projectId: 'empty',
      generatedAt: '2026-12-24T12:00:00+08:00',
      notes: [],
      modelUsed: true,
    }),
  );
  expect(empty).toContain('（暂无已发布笔记）');
  expect(empty).toContain('模型未给出可验证的推断。');
});

test('diff 识别节点新增/移除/变更、边变化与推断增删，相同快照为空', () => {
  const first = snapshot();
  expect(diffPanorama(null, first)).toMatchObject({
    initial: true,
    addedNodes: ['note-a', 'note-b'],
    removedNodes: [],
    empty: false,
  });
  expect(diffPanorama(first, first)).toEqual({
    initial: false,
    addedNodes: [],
    removedNodes: [],
    changedNodes: [],
    addedEdges: [],
    removedEdges: [],
    changedEdges: [],
    addedInferences: [],
    removedInferences: [],
    empty: true,
  });

  const second = buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T13:00:00+08:00',
    notes: [
      { noteId: 'note-a', title: 'Alpha 2', tags: ['git'], body: '摘要变了。' },
      { noteId: 'note-c', title: 'Gamma', tags: [], body: '新笔记。' },
    ],
    modelUsed: true,
    inference: { statements: [{ text: '新推断', noteIds: ['note-c'] }], relations: [] },
  });
  const diff = diffPanorama(first, second);
  expect(diff).toMatchObject({
    initial: false,
    addedNodes: ['note-c'],
    removedNodes: ['note-b'],
    changedNodes: ['note-a'],
    addedEdges: [],
    removedEdges: ['note:note-a->note:note-b'],
    addedInferences: ['新推断'],
    empty: false,
  });
});

test('快照序列化/反序列化校验版本与节点 note_id', () => {
  const built = snapshot();
  expect(parsePanoramaSnapshot(serializePanoramaSnapshot(built))).toEqual(built);
  expect(parsePanoramaSnapshot('不是 JSON')).toBeNull();
  expect(parsePanoramaSnapshot(JSON.stringify({ ...built, version: 2 }))).toBeNull();
  expect(
    parsePanoramaSnapshot(JSON.stringify({ ...built, nodes: [{ ...built.nodes[0], noteId: '' }] })),
  ).toBeNull();
  expect(parsePanoramaSnapshot(JSON.stringify({ ...built, edges: 'bad' }))).toBeNull();
  expect(
    parsePanoramaSnapshot(
      JSON.stringify({ ...built, inferences: [{ text: 'x', noteIds: [], origin: 'inferred' }] }),
    ),
  ).toBeNull();
});
