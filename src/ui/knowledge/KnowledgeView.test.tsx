import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { KnowledgeService } from '@services';
import { KnowledgeView } from './KnowledgeView';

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
  expect(search).toHaveBeenCalledWith('  git rebase  ', { expand: true, filters: false, topK: 8 });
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
  expect(await screen.findByRole('alert')).toHaveTextContent('无法连接 RAG');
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

  expect(await screen.findByRole('alert')).toHaveTextContent('RAG 返回 503');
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
  expect(verify).toHaveBeenCalledWith({
    answer: 'rebase 会重写提交历史。',
    query: 'rebase',
    mode: 'strict',
  });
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
  expect(await screen.findByRole('alert')).toHaveTextContent('RAG 返回 500');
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

test('已索引文档按目录分组折叠展示（不截断 50 篇），点击文档名触发回跳', async () => {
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
  expect(groups[1]).toHaveTextContent('未分组');
  expect(screen.getByTestId('knowledge-docs')).not.toHaveTextContent('仅显示前');

  await userEvent.click(screen.getAllByTestId('knowledge-doc')[0]!.querySelector('button')!);
  expect(onOpenDocument).toHaveBeenCalledWith('课程/第01课.md');
});
