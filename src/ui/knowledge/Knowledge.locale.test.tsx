import { buildKnowledgeIndex } from '@kernel';
import type { ConceptNotesState } from '@kernel';
import type { ConceptNotesService, KnowledgeService, StagingService } from '@services';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import type { ArticleRailProps } from '../rail/ArticleRail';
import { ArticleRail } from '../rail/ArticleRail';
import { ConceptsPanel } from '../rail/ConceptsPanel';
import { LocalGraphPanel } from '../rail/LocalGraphPanel';
import { ReviewRail } from '../rail/ReviewRail';
import { KnowledgeView } from './KnowledgeView';

function englishServices() {
  window.localStorage.clear();
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

function knowledgeService(overrides: Partial<KnowledgeService> = {}): KnowledgeService {
  return {
    status: async () => ({
      chunks: 12,
      drift: false,
      strategy: 'bm25',
      chunksFingerprint: 'fp',
      loadedFingerprint: 'fp',
    }),
    documents: async () => ['课程/第一课.md', '零散.md'],
    search: async () => [],
    verify: async () => {
      throw new Error('unused');
    },
    ...overrides,
  };
}

function stagingStub(overrides: Partial<StagingService> = {}): StagingService {
  const unused = async () => {
    throw new Error('unused');
  };
  return {
    import: async () => [],
    list: async () => [],
    review: unused,
    confirmBlock: unused,
    restoreBlock: unused,
    acknowledge: unused,
    remeasure: unused,
    retransform: unused,
    enterReview: unused,
    discard: async () => undefined,
    originalText: async () => null,
    ...overrides,
  } as unknown as StagingService;
}

const staged = {
  note: { id: 's1', title: '导入稿', body: '# 导入稿', tags: [] },
  report: null,
} as unknown as Awaited<ReturnType<StagingService['list']>>[number];

const knowledge = buildKnowledgeIndex([
  { id: 'n1', title: '笔记', body: '[[目标笔记]]', tags: ['运维'] },
  { id: 'n2', title: '目标笔记', body: '', tags: [] },
]);

const article: ArticleRailProps = {
  note: { id: 'n1', title: '笔记', body: '# 笔记\n\n第一段正文，提到了目标笔记。', tags: ['运维'] },
  knowledge,
  backTitle: null,
  onOpenNote: () => undefined,
  onOpenTag: () => undefined,
  onBack: () => undefined,
};

const panel = { collapsed: false, toggle: () => undefined };

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('English：知识库视图与已索引文档区核心文案、未标记分组与搜索空态', async () => {
  renderWithServices(<KnowledgeView knowledge={knowledgeService()} />, englishServices());

  expect(await screen.findByRole('heading', { name: 'Knowledge base' })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId('knowledge-status')).toHaveTextContent('12'));
  expect(screen.getByTestId('knowledge-status')).toHaveTextContent('No drift');
  expect(screen.getByLabelText('Search source text')).toBeInTheDocument();
  expect(screen.getByTestId('knowledge-search-input')).toHaveAttribute(
    'placeholder',
    'Enter keywords or a question, e.g. the difference between git rebase and merge',
  );
  expect(screen.getByLabelText('Neighbor expansion')).toBeInTheDocument();
  expect(screen.getByLabelText('Bridge filtering')).toBeInTheDocument();
  expect(screen.getByText('Answer traceability check')).toBeInTheDocument();

  const docs = screen.getByTestId('knowledge-docs');
  expect(docs).toHaveTextContent('Indexed documents: 2');
  expect(docs).toHaveTextContent('· 2 tags');
  expect(docs).toHaveTextContent('Click a tag to collapse');
  const groups = screen.getAllByTestId('knowledge-doc-group');
  expect(within(groups[1]!).getByTestId('knowledge-doc-group-name')).toHaveTextContent('Untagged');
  expect(within(groups[1]!).getByTestId('knowledge-doc-group-count')).toHaveTextContent('1 doc');
  expect(screen.getByRole('button', { name: 'By main tag' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('button', { name: 'By all tags' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Expand all' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Collapse all' })).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('Search indexed documents'), 'missing');
  expect(screen.getByTestId('knowledge-docs-empty')).toHaveTextContent(
    'No indexed documents match "missing".',
  );
});

test('English：文章关联栏七段标题、空态与按钮', async () => {
  const empty = buildKnowledgeIndex([{ id: 'e1', title: '', body: '', tags: [] }]);
  renderWithServices(
    <ArticleRail
      note={{ id: 'e1', title: '', body: '', tags: [] }}
      knowledge={empty}
      backTitle="上一篇"
      onOpenNote={() => undefined}
      onOpenTag={() => undefined}
      onBack={() => undefined}
      onSummaryChange={() => undefined}
      onTagAdd={() => undefined}
    />,
    englishServices(),
  );

  expect(screen.getByRole('region', { name: 'Article links' })).toBeVisible();
  for (const name of [
    'Outgoing links',
    'Second-degree links',
    'Tags',
    'Summary',
    'Key concepts',
    'Unlinked mentions',
    'Graph analysis',
  ]) {
    expect(screen.getByRole('region', { name })).toBeInTheDocument();
  }
  expect(screen.getByRole('button', { name: 'Back to previous note' })).toHaveAttribute(
    'title',
    'Back: 上一篇',
  );
  expect(screen.getByText('No [[links]] in the note yet.')).toBeInTheDocument();
  expect(screen.getByText('No other notes link here yet.')).toBeInTheDocument();
  expect(screen.getByText('No second-degree notes yet.')).toBeInTheDocument();
  expect(screen.getByText('This note has no tags yet.')).toBeInTheDocument();
  expect(screen.getByText('No paragraphs to summarize yet.')).toBeInTheDocument();
  expect(screen.getByText('No manually added concepts yet.')).toBeInTheDocument();
  expect(screen.getByText('No unlinked mentions found.')).toBeInTheDocument();
  expect(screen.getByText(/No linked notes yet/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit note summary' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Add tag' }));
  expect(screen.getByRole('textbox', { name: 'New tag' })).toHaveAttribute(
    'placeholder',
    'Type a tag and press Enter',
  );
});

test('English：概念面板与局部图谱的非空文案', async () => {
  const data = new Map<string, ConceptNotesState>();
  const concepts: ConceptNotesService = {
    load: async (noteId) => data.get(noteId) ?? { terms: ['backup'], notes: {} },
    save: async (noteId, state) => {
      data.set(noteId, state);
    },
    remove: async (noteId) => {
      data.delete(noteId);
    },
  };
  const graph = {
    nodes: [
      { id: 'a', title: 'Center', ring: 0 as const, x: 50, y: 50 },
      { id: 'b', title: 'Direct', ring: 1 as const, x: 50, y: 20 },
    ],
    edges: [{ from: 'a', to: 'b' }],
  };
  renderWithServices(
    <>
      <ConceptsPanel noteId="n1" concepts={concepts} />
      <LocalGraphPanel graph={graph} onOpenNote={() => undefined} />
    </>,
    englishServices(),
  );

  expect(await screen.findByRole('button', { name: 'Concept backup' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove concept backup' })).toHaveAttribute(
    'title',
    'Remove concept',
  );
  expect(screen.getByLabelText('Add concept')).toHaveAttribute(
    'placeholder',
    'Type a concept and press Enter',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Concept backup' }));
  expect(screen.getByRole('textbox', { name: 'Explanation for backup' })).toHaveAttribute(
    'placeholder',
    'Write your own explanation; drag the bottom edge to resize',
  );

  expect(screen.getByRole('img', { name: 'Local note graph' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Current note: Center' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open note: Direct' })).toBeInTheDocument();
  expect(screen.getByText('Direct 1 · Second-degree 0')).toBeInTheDocument();
});

test('English：审核台标签、待审核浮层、未接入提示与文章关联标签页', async () => {
  const services = englishServices();
  const first = renderWithServices(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      article={null}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
    services,
  );
  expect(screen.getByLabelText('Reading and review')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pending review' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    screen.getByText('The import service is not connected, so files cannot be reviewed yet.'),
  ).toBeInTheDocument();
  first.unmount();

  const second = renderWithServices(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      article={null}
      staging={stagingStub({ list: async () => [staged] })}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
    services,
  );
  const count = await screen.findByRole('button', {
    name: 'Pending review 1 note, view titles',
  });
  await userEvent.click(count);
  const dialog = screen.getByRole('dialog', { name: 'Pending review titles' });
  expect(dialog).toHaveTextContent('Pending review: 1 note');
  second.unmount();

  renderWithServices(
    <ReviewRail
      panel={panel}
      activeNoteId="n1"
      article={article}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
    services,
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Article links' })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  );
  expect(screen.getByRole('region', { name: 'Article links' })).toBeVisible();
});
