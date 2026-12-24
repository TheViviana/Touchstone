import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { buildPanoramaSnapshot } from '@kernel';
import type { PanoramaService } from '@services';
import { PanoramaPanel } from './PanoramaPanel';

const SNAPSHOT = buildPanoramaSnapshot({
  projectId: 'default',
  generatedAt: '2026-12-24T12:00:00+08:00',
  notes: [
    { noteId: 'note-a', title: 'Alpha', tags: ['git'], body: 'Alpha 正文，引用 [[Beta]]。' },
    { noteId: 'note-b', title: 'Beta', tags: [], body: 'Beta 正文。' },
  ],
  modelUsed: true,
  inference: {
    statements: [{ text: '两篇相关', noteIds: ['note-a', 'note-b'] }],
    relations: [{ fromNoteId: 'note-a', toNoteId: 'note-b', label: '补充' }],
  },
  warnings: ['已发布记录缺少笔记：note-x'],
});

const EMPTY_DIFF = {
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
};

function service(overrides: Partial<PanoramaService> = {}): PanoramaService {
  return {
    load: vi.fn(async () => SNAPSHOT),
    run: vi.fn(async () => ({ snapshot: SNAPSHOT, markdown: '', diff: EMPTY_DIFF })),
    saveAsNote: vi.fn(async () => ({
      id: 'note-pano',
      title: '项目全景：default',
      status: 'draft' as const,
      verdict: 'open' as const,
      tags: ['全景'],
      source: {
        kind: 'manual' as const,
        path: '',
        sha256: '',
        importedAt: '2026-12-24T12:00:00+08:00',
      },
      cleaning: { mode: 'fidelity' as const, report: null, coverage: null },
      rag: {
        docId: null,
        publishedTitle: null,
        publishedAt: null,
        contentHash: null,
        workspace: 'rag2',
      },
      createdAt: '2026-12-24T12:00:00+08:00',
      updatedAt: '2026-12-24T12:00:00+08:00',
      body: '# 项目全景',
    })),
    ...overrides,
  };
}

test('加载已有全景：事实与推断分栏、节点带 note_id、文档含结构图', async () => {
  render(<PanoramaPanel panorama={service()} />);
  await waitFor(() => {
    expect(screen.getByTestId('panorama-meta')).toHaveTextContent('模型推断 已启用');
  });
  const nodes = screen.getAllByTestId('panorama-node').map((node) => node.textContent);
  expect(nodes[0]).toContain('Alpha');
  expect(nodes[0]).toContain('note-a');
  expect(nodes[0]).toContain('事实');
  expect(screen.getByTestId('panorama-facts')).toHaveTextContent('Alpha → Beta（双链）');
  expect(screen.getByTestId('panorama-inferred')).toHaveTextContent('两篇相关');
  expect(screen.getByTestId('panorama-inferred')).toHaveTextContent('note_id：note-a、note-b');
  expect(screen.getByTestId('panorama-inferred-edge')).toHaveTextContent('推断：补充');
  expect(screen.getByTestId('panorama-warnings')).toHaveTextContent('已发布记录缺少笔记：note-x');
  expect(screen.getByTestId('panorama-markdown')).toHaveTextContent('```mermaid');
  expect(screen.getByTestId('panorama-run')).toHaveTextContent('重新生成全景');
});

test('没有全景时提示先生成；点击生成后展示结果与 diff；另存为笔记提示待审核', async () => {
  const user = userEvent.setup();
  const panorama = service({
    load: vi.fn(async () => null),
    run: vi.fn(async () => ({
      snapshot: SNAPSHOT,
      markdown: '',
      diff: {
        ...EMPTY_DIFF,
        initial: true,
        addedNodes: ['note-a', 'note-b'],
        addedEdges: ['e1'],
        empty: false,
      },
    })),
  });
  render(<PanoramaPanel panorama={panorama} />);
  await waitFor(() => {
    expect(screen.getByTestId('panorama-empty')).toBeInTheDocument();
  });
  expect(screen.getByTestId('panorama-save')).toBeDisabled();

  await user.click(screen.getByTestId('panorama-run'));
  await waitFor(() => {
    expect(screen.getAllByTestId('panorama-node')).toHaveLength(2);
  });
  expect(screen.getByTestId('panorama-diff')).toHaveTextContent(
    '首次生成：2 个节点、1 条关系、0 条推断',
  );
  expect(screen.getByTestId('panorama-message')).toHaveTextContent('全景已生成');

  await user.click(screen.getByTestId('panorama-save'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-message')).toHaveTextContent('进入待审核');
  });
  expect(panorama.saveAsNote).toHaveBeenCalledTimes(1);
});

test('重跑显示结构差异摘要；生成与另存失败展示错误', async () => {
  const user = userEvent.setup();
  const panorama = service({
    run: vi
      .fn()
      .mockRejectedValueOnce(new Error('索引不可用'))
      .mockResolvedValueOnce({
        snapshot: SNAPSHOT,
        markdown: '',
        diff: {
          ...EMPTY_DIFF,
          addedNodes: ['note-c'],
          removedNodes: ['note-b'],
          changedNodes: ['note-a'],
          addedEdges: ['e2'],
          removedEdges: ['e1'],
          addedInferences: ['新推断'],
          empty: false,
        },
      }),
    saveAsNote: vi.fn(async () => {
      throw new Error('基线失败');
    }),
  });
  render(<PanoramaPanel panorama={panorama} />);
  await waitFor(() => {
    expect(screen.getByTestId('panorama-run')).toBeEnabled();
  });

  await user.click(screen.getByTestId('panorama-run'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-error')).toHaveTextContent('索引不可用');
  });

  await user.click(screen.getByTestId('panorama-run'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-diff')).toHaveTextContent(
      '与上次快照相比：新增节点 1、移除节点 1、变更节点 1、新增关系 1、移除关系 1、新增推断 1',
    );
  });

  await user.click(screen.getByTestId('panorama-save'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-error')).toHaveTextContent('基线失败');
  });
});

test('加载失败与无变化 diff、未启用模型时的空态', async () => {
  const factOnly = buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: [],
  });
  render(
    <PanoramaPanel
      panorama={service({
        load: vi.fn(async () => factOnly),
        run: vi.fn(async () => ({ snapshot: factOnly, markdown: '', diff: EMPTY_DIFF })),
      })}
    />,
  );
  await waitFor(() => {
    expect(screen.getByTestId('panorama-inferred')).toHaveTextContent('未启用模型推断');
  });
  expect(screen.getByTestId('panorama-facts')).toHaveTextContent('暂无已发布笔记');
  await userEvent.click(screen.getByTestId('panorama-run'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-diff')).toHaveTextContent('没有变化');
  });

  const failing = service({
    load: vi.fn(async () => {
      throw new Error('读取失败');
    }),
  });
  render(<PanoramaPanel panorama={failing} />);
  await waitFor(() => {
    expect(screen.getAllByTestId('panorama-error')[0]).toHaveTextContent('读取失败');
  });
});
