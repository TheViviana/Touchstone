import { act, within, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { KnowledgeService } from '@services';
import { saveDirectoryTagMode } from '../settings/rag-prefs';
import { KnowledgeView } from './KnowledgeView';

beforeEach(() => {
  window.localStorage.clear();
});

const VERIFY_OK = {
  query: 'rebase',
  answer_len: 11,
  source_mode: 'search',
  hits_used: 2,
  mode: 'balanced',
  min_token_recall: 0.6,
  sentences: [
    {
      idx: 1,
      sentence: 'rebase 会重写提交历史。',
      traceable: true,
      match: 'exact',
      matched: { doc: 'kb-git', chunk_id: 'c1', rank: 1, score: 0.8 },
    },
  ],
  total_sentences: 1,
  traceable_count: 1,
  abstain_count: 0,
  skipped_boilerplate: 0,
  untraceable: [],
  coverage: 1,
  coverage_pct: 100,
  all_traceable: true,
  any_traceable: true,
  verdict: 'accept',
  refuse: false,
  refuse_reason: '',
  refuse_suggested_answer: '',
  message: '全部句子均可在命中资料原文中找到依据。',
};

function service(overrides: Partial<KnowledgeService> = {}): KnowledgeService {
  return {
    status: async () => ({
      chunks: 2440,
      drift: false,
      strategy: 'bm25_first+vector_fallback',
      chunksFingerprint: 'fp-1',
      loadedFingerprint: 'fp-1',
    }),
    documents: async () => ['kb-git', 'kb-rust'],
    search: async () => [
      {
        doc: 'kb-git',
        chunkId: 'c1',
        text: 'git rebase 会把提交重新应用到新基点。',
        score: 0.912,
        section: '第三节',
        rrScore: 0.77,
      },
    ],
    verify: async () => VERIFY_OK,
    ...overrides,
  };
}

test('换知识库服务后旧请求晚到不覆盖新结果', async () => {
  const gate: { release?: () => void } = {};
  const slow = service({
    status: async () => {
      await new Promise<void>((resolve) => {
        gate.release = resolve;
      });
      return {
        chunks: 999,
        drift: true,
        strategy: '旧服务',
        chunksFingerprint: '',
        loadedFingerprint: '',
      };
    },
  });
  const { rerender } = render(<KnowledgeView knowledge={slow} />);

  rerender(
    <KnowledgeView
      knowledge={service({
        status: async () => ({
          chunks: 7,
          drift: false,
          strategy: '新服务',
          chunksFingerprint: '',
          loadedFingerprint: '',
        }),
      })}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('knowledge-status')).toHaveTextContent('7'));

  await act(async () => {
    gate.release?.();
  });
  const status = screen.getByTestId('knowledge-status');
  expect(status).toHaveTextContent('7');
  expect(status).not.toHaveTextContent('999');
});

test('加载后展示索引健康与已索引文档', async () => {
  render(<KnowledgeView knowledge={service()} />);

  await waitFor(() => {
    expect(screen.getByTestId('knowledge-status')).toHaveTextContent('2440');
  });
  expect(screen.getByTestId('knowledge-status')).toHaveTextContent('无漂移');
  expect(screen.getByTestId('knowledge-status')).toHaveTextContent('bm25_first+vector_fallback');
  expect(screen.getByTestId('knowledge-status')).toHaveTextContent('fp-1');
  expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('2 篇');
  expect(screen.getAllByTestId('knowledge-doc').map((node) => node.textContent)).toEqual([
    'kb-git',
    'kb-rust',
  ]);
});

test('输入检索词后调用 search 并展示命中详情', async () => {
  const search = vi.fn(async () => [
    {
      doc: 'kb-git',
      chunkId: 'c1',
      text: 'git rebase 会把提交重新应用到新基点。',
      score: 0.912,
      section: '第三节',
      rrScore: 0.77,
    },
  ]);
  render(<KnowledgeView knowledge={service({ search })} />);
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('2 篇'));

  await userEvent.click(screen.getByLabelText('近邻扩展'));
  await userEvent.click(screen.getByLabelText('桥内过滤'));
  await userEvent.type(screen.getByTestId('knowledge-search-input'), '  git rebase  ');
  await userEvent.click(screen.getByTestId('knowledge-search-submit'));

  const hit = await screen.findByTestId('knowledge-hit');
  expect(search).toHaveBeenCalledWith(
    '  git rebase  ',
    { expand: true, filters: false, topK: 8 },
    'zh-Hans',
  );
  expect(hit).toHaveTextContent('kb-git');
  expect(hit).toHaveTextContent('第三节');
  expect(hit).toHaveTextContent('c1');
  expect(hit).toHaveTextContent('0.912');
  expect(hit).toHaveTextContent('git rebase 会把提交重新应用到新基点。');
  expect(screen.getByTestId('knowledge-results')).toHaveTextContent('命中 1 个知识块');
});

test('检索无结果显示空提示，检索失败显示错误', async () => {
  const search = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('无法连接 RAG'));
  render(<KnowledgeView knowledge={service({ search })} />);
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('2 篇'));

  await userEvent.type(screen.getByTestId('knowledge-search-input'), '不存在');
  await userEvent.click(screen.getByTestId('knowledge-search-submit'));
  expect(await screen.findByTestId('knowledge-results')).toHaveTextContent('没有命中');

  await userEvent.click(screen.getByTestId('knowledge-search-submit'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('检索失败，请稍后重试');
  expect(within(alert).getByTestId('error-detail')).toHaveTextContent('无法连接 RAG');
});

test('状态加载失败显示错误且可重试', async () => {
  const status = vi.fn().mockRejectedValueOnce(new Error('RAG 返回 503')).mockResolvedValueOnce({
    chunks: 10,
    drift: true,
    strategy: 'bm25',
    chunksFingerprint: 'a',
    loadedFingerprint: 'b',
  });
  render(<KnowledgeView knowledge={service({ status })} />);

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('无法读取知识库状态');
  expect(within(alert).getByTestId('error-detail')).toHaveTextContent('RAG 返回 503');
  await userEvent.click(screen.getByRole('button', { name: '刷新状态' }));

  await waitFor(() => expect(screen.getByTestId('knowledge-status')).toHaveTextContent('10'));
  expect(screen.getByTestId('knowledge-status')).toHaveTextContent('有漂移');
});

test('答案溯源校验调用 verify 并展示判定、覆盖率与逐句依据', async () => {
  const verify = vi.fn(async () => VERIFY_OK);
  render(<KnowledgeView knowledge={service({ verify })} />);
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('2 篇'));

  await userEvent.type(screen.getByTestId('knowledge-verify-answer'), 'rebase 会重写提交历史。');
  await userEvent.type(screen.getByTestId('knowledge-verify-query'), 'rebase');
  await userEvent.selectOptions(screen.getByTestId('knowledge-verify-mode'), 'strict');
  await userEvent.click(screen.getByTestId('knowledge-verify-submit'));

  const result = await screen.findByTestId('knowledge-verify-result');
  expect(verify).toHaveBeenCalledWith(
    {
      answer: 'rebase 会重写提交历史。',
      query: 'rebase',
      mode: 'strict',
    },
    'zh-Hans',
  );
  expect(result).toHaveTextContent('判定：通过');
  expect(result).toHaveTextContent('覆盖 100%（1/1 句）');
  const sentence = screen.getByTestId('knowledge-verify-sentence');
  expect(sentence).toHaveTextContent('可溯源');
  expect(sentence).toHaveTextContent('rebase 会重写提交历史。');
  expect(sentence).toHaveTextContent('kb-git#c1');
});

test('答案校验展示未溯源句子、拒绝建议与失败错误', async () => {
  const verify = vi
    .fn()
    .mockResolvedValueOnce({
      ...VERIFY_OK,
      verdict: 'partial',
      coverage: 0.5,
      coverage_pct: 50,
      traceable_count: 1,
      total_sentences: 2,
      all_traceable: false,
      refuse: false,
      message: '以下句子未在命中资料原文中找到依据：编造结论。',
      sentences: [
        VERIFY_OK.sentences[0],
        {
          idx: 2,
          sentence: '编造结论。',
          traceable: false,
          match: null,
          matched: null,
        },
      ],
    })
    .mockResolvedValueOnce({
      ...VERIFY_OK,
      verdict: 'refuse',
      coverage: 0,
      coverage_pct: 0,
      traceable_count: 0,
      total_sentences: 1,
      all_traceable: false,
      any_traceable: false,
      refuse: true,
      refuse_reason: 'none_traceable',
      refuse_suggested_answer: '资料中未提及该问题的确切依据。',
      sentences: [],
    })
    .mockRejectedValueOnce(new Error('RAG 返回 500'));
  render(<KnowledgeView knowledge={service({ verify })} />);
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('2 篇'));

  await userEvent.type(screen.getByTestId('knowledge-verify-answer'), '第一句。第二句。');
  await userEvent.click(screen.getByTestId('knowledge-verify-submit'));

  const partial = await screen.findByTestId('knowledge-verify-result');
  expect(partial).toHaveTextContent('部分未溯源');
  expect(partial).toHaveTextContent('50%');
  expect(screen.getAllByTestId('knowledge-verify-sentence')[1]).toHaveTextContent('未溯源');

  await userEvent.click(screen.getByTestId('knowledge-verify-submit'));
  await waitFor(() =>
    expect(screen.getByTestId('knowledge-verify-result')).toHaveTextContent('拒绝：证据不足'),
  );
  expect(screen.getByTestId('knowledge-verify-result')).toHaveTextContent(
    '建议：资料中未提及该问题的确切依据。',
  );

  await userEvent.click(screen.getByTestId('knowledge-verify-submit'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('答案校验失败，请稍后重试');
  expect(within(alert).getByTestId('error-detail')).toHaveTextContent('RAG 返回 500');
});

test('注入全景服务后可通过「项目全景」按钮展开面板', async () => {
  const panorama = {
    load: vi.fn(async () => null),
    run: vi.fn(async () => {
      throw new Error('不触发');
    }),
    saveAsNote: vi.fn(async () => {
      throw new Error('不触发');
    }),
  };
  render(<KnowledgeView knowledge={service()} panorama={panorama} />);
  await waitFor(() => {
    expect(screen.getByTestId('knowledge-status')).toHaveTextContent('2440');
  });
  expect(screen.queryByTestId('panorama-panel')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('toggle-panorama'));
  expect(await screen.findByTestId('panorama-panel')).toBeInTheDocument();
  expect(screen.getByTestId('panorama-empty')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('toggle-panorama'));
  expect(screen.queryByTestId('panorama-panel')).not.toBeInTheDocument();
});

test('已索引文档按标签分组折叠展示（不截断 50 篇），点击文档名触发回跳', async () => {
  const docs = Array.from({ length: 60 }, (_, index) =>
    index < 40 ? `课程/第${String(index + 1).padStart(2, '0')}课.md` : `资料-${index}.md`,
  );
  const onOpenDocument = vi.fn();
  render(
    <KnowledgeView
      knowledge={service({ documents: async () => docs })}
      onOpenDocument={onOpenDocument}
    />,
  );

  await waitFor(() => expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(60));
  const groups = screen.getAllByTestId('knowledge-doc-group');
  expect(groups).toHaveLength(2);
  expect(groups[0]).toHaveTextContent('课程');
  expect(groups[0]).toHaveTextContent('40 篇');
  expect(groups[1]).toHaveTextContent('未标记');
  expect(screen.getByTestId('knowledge-docs')).not.toHaveTextContent('仅显示前');

  await userEvent.click(screen.getAllByTestId('knowledge-doc')[0]!.querySelector('button')!);
  expect(onOpenDocument).toHaveBeenCalledWith('课程/第01课.md');
});

test('按主标签分组：显式首标签优先、其余标签作为可筛选角标，目录默认取末级', async () => {
  const docs = ['git.md', '运维/备份.md', '运维/数据库/恢复.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['Git', '#运维', 'git'] : []);
  render(
    <KnowledgeView
      knowledge={service({ documents: async () => docs })}
      tagsForDocument={tagsForDocument}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('4 篇'));

  const groups = screen.getAllByTestId('knowledge-doc-group');
  expect(groups.map((group) => group.getAttribute('data-source'))).toEqual([
    'explicit',
    'directory',
    'directory',
    'none',
  ]);
  expect(
    groups.map((group) => within(group).getByTestId('knowledge-doc-group-name').textContent),
  ).toEqual(['Git', '数据库', '运维', '未标记']);
  expect(
    groups.map((group) => within(group).getByTestId('knowledge-doc-group-count').textContent),
  ).toEqual(['1 篇', '1 篇', '1 篇', '1 篇']);
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(4);
  expect(screen.getAllByText('git.md')).toHaveLength(1);
  expect(screen.getByTestId('knowledge-doc-tag-chip')).toHaveTextContent('#运维');
  expect(screen.queryByTestId('knowledge-doc-filter')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('knowledge-doc-tag-chip'));
  expect(screen.getByTestId('knowledge-doc-filter')).toHaveTextContent('当前标签：#运维');
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(2);
  expect(screen.getByText('git.md')).toBeInTheDocument();
  expect(screen.getByText('运维/备份.md')).toBeInTheDocument();
  expect(screen.queryByText('运维/数据库/恢复.md')).not.toBeInTheDocument();
  expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('匹配 2 篇');

  await userEvent.click(screen.getByLabelText('清除标签筛选'));
  expect(screen.queryByTestId('knowledge-doc-filter')).not.toBeInTheDocument();
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(4);
});

test('可切换按全部标签浏览：同一篇按全部显式标签重复出现，并记住分组视角', async () => {
  const docs = ['git.md', '运维/备份.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['Git', '运维'] : []);
  render(
    <KnowledgeView
      knowledge={service({ documents: async () => docs })}
      tagsForDocument={tagsForDocument}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('3 篇'));
  expect(screen.getByTestId('knowledge-doc-view-primary')).toHaveAttribute('aria-pressed', 'true');

  await userEvent.click(screen.getByTestId('knowledge-doc-view-all'));
  expect(screen.getByTestId('knowledge-doc-view-all')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('knowledge-doc-view-primary')).toHaveAttribute('aria-pressed', 'false');
  expect(window.localStorage.getItem('touchstone.knowledge.view')).toBe('all');
  expect(screen.getAllByText('git.md')).toHaveLength(2);
  expect(screen.queryByTestId('knowledge-doc-tag-chip')).not.toBeInTheDocument();
  const ops = screen
    .getAllByTestId('knowledge-doc-group')
    .find((group) => within(group).getByTestId('knowledge-doc-group-name').textContent === '运维')!;
  expect(within(ops).getByTestId('knowledge-doc-group-count')).toHaveTextContent('2 篇');
  expect(within(ops).getByText('git.md')).toBeInTheDocument();
  expect(within(ops).getByText('运维/备份.md')).toBeInTheDocument();
});

test('按文档名或标签搜索，无结果给出空提示，清空后恢复全部分组', async () => {
  const docs = ['git.md', '运维/备份.md', '运维/数据库/恢复.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['Git', '运维'] : []);
  render(
    <KnowledgeView
      knowledge={service({ documents: async () => docs })}
      tagsForDocument={tagsForDocument}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('4 篇'));

  const search = screen.getByLabelText('搜索已索引文档');
  await userEvent.type(search, '数据库/恢复');
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(1);
  expect(screen.getByText('运维/数据库/恢复.md')).toBeInTheDocument();
  expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('匹配 1 篇');

  await userEvent.clear(search);
  await userEvent.type(search, '不存在');
  expect(screen.getByTestId('knowledge-docs-empty')).toHaveTextContent('没有匹配「不存在」');
  expect(screen.queryAllByTestId('knowledge-doc-group')).toHaveLength(0);

  await userEvent.clear(search);
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(4);
});

test('分组超过 4 个时默认只展开前 3 组，支持全部展开/收起并持久化折叠状态', async () => {
  const docs = ['A/1.md', 'B/2.md', 'C/3.md', 'D/4.md', 'E/5.md'];
  const first = render(<KnowledgeView knowledge={service({ documents: async () => docs })} />);
  await waitFor(() => expect(screen.getAllByTestId('knowledge-doc-group')).toHaveLength(5));
  const summaries = () =>
    screen
      .getAllByTestId('knowledge-doc-group')
      .map((group) => group.querySelector<HTMLButtonElement>('.knowledge-doc-group__summary')!);
  expect(summaries().map((button) => button.getAttribute('aria-expanded'))).toEqual([
    'true',
    'true',
    'true',
    'false',
    'false',
  ]);
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(3);
  expect(screen.queryByText('D/4.md')).not.toBeInTheDocument();

  await userEvent.click(summaries()[3]!);
  expect(summaries()[3]!.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('D/4.md')).toBeInTheDocument();
  expect(window.localStorage.getItem('touchstone.knowledge.groups.v1')).toContain(
    '"primary:directory:D":true',
  );

  await userEvent.click(screen.getByTestId('knowledge-doc-collapse-all'));
  expect(summaries().every((button) => button.getAttribute('aria-expanded') === 'false')).toBe(
    true,
  );
  expect(screen.queryAllByTestId('knowledge-doc')).toHaveLength(0);

  await userEvent.click(screen.getByTestId('knowledge-doc-expand-all'));
  expect(screen.getAllByTestId('knowledge-doc')).toHaveLength(5);
  await userEvent.click(summaries()[0]!);
  expect(summaries()[0]!.getAttribute('aria-expanded')).toBe('false');

  first.unmount();
  render(<KnowledgeView knowledge={service({ documents: async () => docs })} />);
  await waitFor(() => expect(screen.getAllByTestId('knowledge-doc-group')).toHaveLength(5));
  expect(summaries()[0]!.getAttribute('aria-expanded')).toBe('false');
  expect(summaries()[4]!.getAttribute('aria-expanded')).toBe('true');
});

test('RAG 设置切换目录自动标签规则后，知识库无需刷新即可重算分组', async () => {
  render(
    <KnowledgeView knowledge={service({ documents: async () => ['课程/计算机网络/传输层.md'] })} />,
  );
  await waitFor(() =>
    expect(screen.getByTestId('knowledge-doc-group-name')).toHaveTextContent('计算机网络'),
  );

  act(() => {
    saveDirectoryTagMode('full');
  });
  expect(screen.getByTestId('knowledge-doc-group-name')).toHaveTextContent('课程/计算机网络');
  expect(window.localStorage.getItem('touchstone.rag.directoryTagMode')).toBe('full');
});
