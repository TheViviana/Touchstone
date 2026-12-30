import { fnv1a64 } from '@kernel';
import type { VerdictSuggestion, VerdictSuggestionArgs } from '@services';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { VerdictBar } from './VerdictBar';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

afterEach(() => {
  window.localStorage.clear();
});

test('VerdictBar 切换判定并保存理由与多条证据', async () => {
  const onVerdict = vi.fn();
  const { rerender } = render(<VerdictBar noteId="note-1" verdict="open" onVerdict={onVerdict} />);
  await userEvent.click(screen.getByRole('button', { name: '支持' }));
  expect(onVerdict).toHaveBeenCalledWith('supported');
  rerender(<VerdictBar noteId="note-1" verdict="supported" onVerdict={onVerdict} />);

  const toggle = screen.getByTestId('verdict-review-toggle');
  // 结论记录以浮窗承载，触发按钮在第一排带描边，文案固定不随开合变化。
  expect(toggle).toHaveClass('button');
  expect(toggle).toHaveTextContent('结论记录');
  await userEvent.click(toggle);
  expect(screen.getByTestId('verdict-review')).toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByTestId('verdict-record-save')).toBeDisabled();
  await userEvent.type(screen.getByLabelText('判定理由'), ' 原文与统计一致 ');
  fireEvent.change(screen.getByLabelText('证据与引用'), {
    target: { value: '第 1 页\n https://example.org/ref \n\n' },
  });
  expect(screen.getByTestId('verdict-record-save')).toBeEnabled();
  await userEvent.click(screen.getByTestId('verdict-record-save'));

  await waitFor(() => expect(services.assistant.verdictRecords.get('note-1')).not.toBeNull());
  const record = services.assistant.verdictRecords.get('note-1');
  expect(record).toMatchObject({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '原文与统计一致',
    evidence: [
      { kind: 'page', text: '第 1 页', locator: '1' },
      { kind: 'url', text: 'https://example.org/ref', ref: 'https://example.org/ref' },
    ],
  });
  expect(record?.updatedAt).not.toBe('');
  // 保存后浮窗保持打开并显示时间，按钮回到禁用态。
  expect(screen.getByTestId('verdict-record-save')).toBeDisabled();
  expect(screen.getByText(/已记录于/)).toBeInTheDocument();
  expect(toggle).toHaveTextContent('结论记录');
  expect(toggle).not.toHaveTextContent('已补充');
  expect(toggle).toHaveAttribute('data-recorded', 'true');
  expect(toggle.querySelector('.verdict-record-dot')).not.toBeNull();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('VerdictBar 切换笔记时载入对应记录，保存异常就地提示', async () => {
  await services.assistant.verdictRecords.save({
    noteId: 'note-1',
    verdict: 'refuted',
    reason: '旧理由',
    evidence: ['旧证据'],
  });
  const { rerender } = render(<VerdictBar noteId="note-1" verdict="refuted" onVerdict={vi.fn()} />);
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveValue('旧理由');
  expect(screen.getByLabelText('证据与引用')).toHaveValue('旧证据');

  rerender(<VerdictBar noteId="note-2" verdict="open" onVerdict={vi.fn()} />);
  // 切换笔记时记录浮窗自动收起，重新点开看到的是新笔记的空记录。
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveValue('');
  const spy = vi.spyOn(Storage.prototype, 'setItem');
  // 保存异常经错误提示就地展示，界面可重试。
  const saveSpy = vi
    .spyOn(services.assistant.verdictRecords, 'save')
    .mockRejectedValue(new Error('磁盘只读'));
  fireEvent.change(screen.getByLabelText('判定理由'), { target: { value: '理由' } });
  await userEvent.click(screen.getByTestId('verdict-record-save'));
  await waitFor(() => expect(screen.getByText('磁盘只读')).toBeInTheDocument());
  saveSpy.mockRestore();
  spy.mockRestore();
});

test('待验证且未记录理由时，⚠ 标记点开才显示结论检验整句，记录后自动消失', async () => {
  const { rerender } = render(<VerdictBar noteId="note-adv" verdict="open" onVerdict={vi.fn()} />);
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();
  const trigger = screen.getByTestId('verdict-advisory-trigger');
  // ⚠ 独立挂在三态分段右侧，不占分段宽度。
  expect(screen.getByRole('group', { name: '结论检验' })).not.toContainElement(trigger);
  await userEvent.click(trigger);
  const advisory = screen.getByTestId('verdict-advisory');
  expect(advisory).toHaveTextContent('当前为「待验证」且尚未记录理由/证据');
  expect(advisory).toHaveTextContent('不阻断发布');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();
  await userEvent.click(trigger);
  await userEvent.click(trigger);
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();

  rerender(<VerdictBar noteId="note-adv" verdict="supported" onVerdict={vi.fn()} />);
  expect(screen.queryByTestId('verdict-advisory-trigger')).not.toBeInTheDocument();

  rerender(<VerdictBar noteId="note-adv" verdict="open" onVerdict={vi.fn()} />);
  expect(screen.getByTestId('verdict-advisory-trigger')).toBeInTheDocument();
  await services.assistant.verdictRecords.save({
    noteId: 'note-adv',
    verdict: 'open',
    reason: '已核对原文',
    evidence: [],
  });
  await waitFor(() =>
    expect(screen.queryByTestId('verdict-advisory-trigger')).not.toBeInTheDocument(),
  );
});

test('已有记录后切换判定：提示原记录判定，保存按钮可用并同步判定与正文指纹', async () => {
  const body = '# 主张\n\n原文依据';
  const hash = fnv1a64(body);
  await services.assistant.verdictRecords.save({
    noteId: 'note-switch',
    verdict: 'open',
    reason: '待核对',
    evidence: ['第 1 页'],
    noteHash: hash,
  });
  const { rerender } = render(
    <VerdictBar noteId="note-switch" verdict="open" body={body} onVerdict={vi.fn()} />,
  );
  rerender(<VerdictBar noteId="note-switch" verdict="supported" body={body} onVerdict={vi.fn()} />);
  const toggle = screen.getByTestId('verdict-review-toggle');
  expect(toggle).toHaveAttribute('data-verdict-mismatch', 'true');
  await userEvent.click(toggle);
  expect(screen.getByTestId('verdict-verdict-mismatch')).toHaveTextContent(
    '原记录针对「待验证」判定；保存后更新为「支持」',
  );
  const save = screen.getByTestId('verdict-record-save');
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await waitFor(() =>
    expect(services.assistant.verdictRecords.get('note-switch')?.verdict).toBe('supported'),
  );
  expect(services.assistant.verdictRecords.get('note-switch')?.noteHash).toBe(hash);
  await waitFor(() =>
    expect(screen.queryByTestId('verdict-verdict-mismatch')).not.toBeInTheDocument(),
  );
  expect(toggle).not.toHaveAttribute('data-verdict-mismatch');
});

test('正文在记录保存后被改动：标记可能已过期，保存即可刷新指纹', async () => {
  const original = '原始正文';
  await services.assistant.verdictRecords.save({
    noteId: 'note-stale',
    verdict: 'supported',
    reason: '依据原文',
    evidence: [],
    noteHash: fnv1a64(original),
  });
  render(
    <VerdictBar
      noteId="note-stale"
      verdict="supported"
      body={'原始正文，已追加新段落'}
      onVerdict={vi.fn()}
    />,
  );
  const toggle = screen.getByTestId('verdict-review-toggle');
  expect(toggle).toHaveAttribute('data-stale', 'true');
  expect(toggle).toHaveAttribute('title', '正文已变动，结论记录可能已过期');
  expect(toggle.querySelector('.verdict-record-dot')).toHaveAttribute('data-stale', 'true');
  await userEvent.click(toggle);
  expect(screen.getByTestId('verdict-stale-notice')).toHaveTextContent('原依据可能已过期');
  const save = screen.getByTestId('verdict-record-save');
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await waitFor(() =>
    expect(services.assistant.verdictRecords.get('note-stale')?.noteHash).toBe(
      fnv1a64('原始正文，已追加新段落'),
    ),
  );
  await waitFor(() => expect(screen.queryByTestId('verdict-stale-notice')).not.toBeInTheDocument());
  expect(toggle).not.toHaveAttribute('data-stale');
});

test('证伪且未记录理由时显示证伪提醒，理由占位随判定变化，记录后提醒消失', async () => {
  const { rerender } = render(
    <VerdictBar noteId="note-refuted" verdict="open" onVerdict={vi.fn()} />,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveAttribute('placeholder', '为什么仍待验证？');
  await userEvent.keyboard('{Escape}');
  rerender(<VerdictBar noteId="note-refuted" verdict="refuted" onVerdict={vi.fn()} />);
  const trigger = screen.getByTestId('verdict-advisory-trigger');
  await userEvent.click(trigger);
  const advisory = screen.getByTestId('verdict-advisory');
  expect(advisory).toHaveTextContent('当前为「证伪」且尚未记录理由/证据');
  expect(advisory).toHaveTextContent('反例或矛盾来源');
  expect(advisory).toHaveTextContent('不阻断发布');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveAttribute(
    'placeholder',
    '反例、矛盾点或为何不再可信？',
  );
  fireEvent.change(screen.getByLabelText('判定理由'), { target: { value: '与来源矛盾' } });
  await userEvent.click(screen.getByTestId('verdict-record-save'));
  await waitFor(() =>
    expect(screen.queryByTestId('verdict-advisory-trigger')).not.toBeInTheDocument(),
  );
});

test('证据条目实时解析：点击笔记回跳、链接外开并收起浮窗，未找到时留在浮窗', async () => {
  const onOpenNoteRef = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  const onOpenExternal = vi.fn();
  render(
    <VerdictBar
      noteId="note-jump"
      verdict="supported"
      onVerdict={vi.fn()}
      onOpenNoteRef={onOpenNoteRef}
      onOpenExternal={onOpenExternal}
    />,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.queryByTestId('verdict-evidence-list')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('证据与引用'), {
    target: { value: '[[另一篇]] 反例\nhttps://example.org/ref\n第 7 页原文\n> 引用原句\n随手记' },
  });
  const list = screen.getByTestId('verdict-evidence-list');
  expect(list).toHaveTextContent('笔记');
  expect(list).toHaveTextContent('链接');
  expect(list).toHaveTextContent('页码');
  expect(list).toHaveTextContent('引文');
  expect(list).toHaveTextContent('说明');
  expect(screen.getByTestId('verdict-evidence-page')).toHaveTextContent('p.7');
  // 页码、引文、说明是静态条目，不渲染成按钮。
  expect(screen.getByTestId('verdict-evidence-page').tagName).toBe('SPAN');
  expect(screen.getByTestId('verdict-evidence-quote').tagName).toBe('SPAN');
  expect(screen.getByTestId('verdict-evidence-manual').tagName).toBe('SPAN');

  // 上层返回 false（未找到目标笔记）：留在浮窗，不收起。
  await userEvent.click(screen.getByTestId('verdict-evidence-note'));
  expect(onOpenNoteRef).toHaveBeenCalledWith('另一篇');
  expect(screen.getByTestId('verdict-review')).toBeInTheDocument();

  // 再次点击找到目标：收起浮窗。
  await userEvent.click(screen.getByTestId('verdict-evidence-note'));
  expect(onOpenNoteRef).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  await userEvent.click(screen.getByTestId('verdict-evidence-url'));
  expect(onOpenExternal).toHaveBeenCalledWith('https://example.org/ref');
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
});

test('未提供回跳回调时证据条目只展示不可点击', async () => {
  await services.assistant.verdictRecords.save({
    noteId: 'note-plain',
    verdict: 'supported',
    reason: '依据',
    evidence: ['[[另一篇]]', 'https://example.org/a'],
  });
  render(<VerdictBar noteId="note-plain" verdict="supported" onVerdict={vi.fn()} />);
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByTestId('verdict-evidence-note').tagName).toBe('SPAN');
  expect(screen.getByTestId('verdict-evidence-url').tagName).toBe('SPAN');
});

test('AI 建议草稿只显示预览不自动保存，确认填入后才改判定与文本，手动保存才写入记录', async () => {
  let resolveSuggest!: (draft: VerdictSuggestion) => void;
  const onSuggest = vi.fn(
    (args: VerdictSuggestionArgs) =>
      new Promise<VerdictSuggestion>((resolve) => {
        expect(args.title).toBe('备份策略');
        resolveSuggest = resolve;
      }),
  );
  const onVerdict = vi.fn();
  const saveSpy = vi.spyOn(services.assistant.verdictRecords, 'save');
  const { rerender } = render(
    <VerdictBar
      noteId="note-ai"
      title="备份策略"
      verdict="open"
      body="每周全量备份"
      onVerdict={onVerdict}
      onSuggest={onSuggest}
    />,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  await userEvent.click(screen.getByTestId('verdict-ai-suggest'));
  expect(onSuggest).toHaveBeenCalledWith(
    expect.objectContaining({
      noteId: 'note-ai',
      title: '备份策略',
      body: '每周全量备份',
      verdict: 'open',
      reason: '',
      evidence: [''],
    }),
  );
  expect(screen.getByTestId('verdict-ai-suggest')).toBeDisabled();
  expect(screen.getByTestId('verdict-ai-suggest')).toHaveTextContent('生成建议中…');
  expect(saveSpy).not.toHaveBeenCalled();

  await act(async () => {
    resolveSuggest({
      verdict: 'refuted',
      reason: '与来源矛盾',
      evidence: ['第 3 页', '[[另一篇]] 反例'],
    });
  });
  const card = await screen.findByTestId('verdict-ai-suggestion');
  expect(card).toHaveTextContent('建议判定：证伪');
  expect(screen.getByTestId('verdict-ai-reason')).toHaveTextContent('与来源矛盾');
  expect(screen.getByTestId('verdict-ai-evidence')).toHaveTextContent('第 3 页');
  expect(screen.getByTestId('verdict-ai-evidence')).toHaveTextContent('[[另一篇]] 反例');
  // 生成建议本身不改判定、不改进度文本，也不写入结论记录。
  expect(onVerdict).not.toHaveBeenCalled();
  expect(screen.getByLabelText('判定理由')).toHaveValue('');
  expect(screen.getByLabelText('证据与引用')).toHaveValue('');
  expect(saveSpy).not.toHaveBeenCalled();

  await userEvent.click(screen.getByTestId('verdict-ai-apply'));
  expect(onVerdict).toHaveBeenCalledWith('refuted');
  expect(screen.getByLabelText('判定理由')).toHaveValue('与来源矛盾');
  expect(screen.getByLabelText('证据与引用')).toHaveValue('第 3 页\n[[另一篇]] 反例');
  expect(screen.queryByTestId('verdict-ai-suggestion')).not.toBeInTheDocument();
  expect(saveSpy).not.toHaveBeenCalled();
  // 真实界面由 onVerdict 驱动外层把 verdict 传回；这里手动回传拟真。
  rerender(
    <VerdictBar
      noteId="note-ai"
      title="备份策略"
      verdict="refuted"
      body="每周全量备份"
      onVerdict={onVerdict}
      onSuggest={onSuggest}
    />,
  );

  await userEvent.click(screen.getByTestId('verdict-record-save'));
  await waitFor(() =>
    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        noteId: 'note-ai',
        verdict: 'refuted',
        reason: '与来源矛盾',
        evidence: ['第 3 页', '[[另一篇]] 反例'],
      }),
      'zh-Hans',
    ),
  );
  saveSpy.mockRestore();
});

test('AI 建议失败显示错误且不覆盖输入，放弃可收起预览，切换笔记清除草稿', async () => {
  const onSuggest = vi
    .fn()
    .mockResolvedValueOnce({ verdict: 'supported', reason: '依据', evidence: [] })
    .mockRejectedValueOnce(new Error('AI 未返回可用的建议内容，请重试'))
    .mockResolvedValueOnce({ verdict: 'supported', reason: '草稿', evidence: ['> 引文'] });
  const { rerender } = render(
    <VerdictBar noteId="note-err" verdict="open" onVerdict={vi.fn()} onSuggest={onSuggest} />,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  await userEvent.click(screen.getByTestId('verdict-ai-suggest'));
  await screen.findByTestId('verdict-ai-suggestion');
  await userEvent.click(screen.getByTestId('verdict-ai-discard'));
  expect(screen.queryByTestId('verdict-ai-suggestion')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('verdict-ai-suggest'));
  expect(await screen.findByTestId('verdict-ai-error')).toHaveTextContent(
    'AI 未返回可用的建议内容，请重试',
  );
  expect(screen.queryByTestId('verdict-ai-suggestion')).not.toBeInTheDocument();
  expect(screen.getByLabelText('判定理由')).toHaveValue('');

  await userEvent.click(screen.getByTestId('verdict-ai-suggest'));
  await screen.findByTestId('verdict-ai-suggestion');
  rerender(
    <VerdictBar noteId="note-next" verdict="open" onVerdict={vi.fn()} onSuggest={onSuggest} />,
  );
  await waitFor(() =>
    expect(screen.queryByTestId('verdict-ai-suggestion')).not.toBeInTheDocument(),
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.queryByTestId('verdict-ai-suggestion')).not.toBeInTheDocument();
});

test('未注入 AI 建议能力时不显示 AI 入口', async () => {
  render(<VerdictBar noteId="note-noai" verdict="open" onVerdict={vi.fn()} />);
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.queryByTestId('verdict-ai')).not.toBeInTheDocument();
});

test('增删句级标注只更新记录时间时，不覆盖结论记录浮窗里尚未保存的输入', async () => {
  const { services } = renderWithServices(
    <VerdictBar noteId="note-sentence-edit" verdict="open" onVerdict={vi.fn()} />,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  fireEvent.change(screen.getByLabelText('判定理由'), { target: { value: '正在写的理由' } });
  fireEvent.change(screen.getByLabelText('证据与引用'), { target: { value: '> 待核对引用' } });
  await act(async () => {
    await services.assistant.verdictRecords.saveAnnotation('note-sentence-edit', {
      quote: '被标注的句子',
      verdict: 'supported',
    });
  });
  expect(screen.getByLabelText('判定理由')).toHaveValue('正在写的理由');
  expect(screen.getByLabelText('证据与引用')).toHaveValue('> 待核对引用');
  // 保存后浮窗内出现历史时间线条目。
  expect(screen.getByTestId('verdict-history')).toHaveTextContent('历史时间线（1）');
});
