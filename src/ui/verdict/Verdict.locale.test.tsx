import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { SentencePanel } from './SentencePanel';
import { VerdictBar } from './VerdictBar';
import { VerdictHistory } from './VerdictHistory';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

test('VerdictBar 英文下展示状态、按钮、提示与保存状态', async () => {
  const services = englishServices();
  const onVerdict = vi.fn();
  renderWithServices(<VerdictBar noteId="note-1" verdict="open" onVerdict={onVerdict} />, services);

  expect(screen.getByRole('group', { name: 'Verdict check' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Supported' }));
  expect(onVerdict).toHaveBeenCalledWith('supported');
  expect(screen.getByRole('button', { name: 'Refuted' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'To verify' })).toHaveAttribute('aria-pressed', 'true');

  await userEvent.click(screen.getByTestId('verdict-advisory-trigger'));
  expect(screen.getByTestId('verdict-advisory')).toHaveTextContent(
    'Verdict check: this note is "To verify"',
  );
  await userEvent.click(screen.getByTestId('verdict-advisory-trigger'));

  const toggle = screen.getByTestId('verdict-review-toggle');
  expect(toggle).toHaveTextContent('Verdict record');
  await userEvent.click(toggle);
  expect(screen.getByTestId('verdict-review')).toHaveAttribute('aria-label', 'Verdict record');
  expect(screen.getByLabelText('Verdict reason')).toHaveAttribute(
    'placeholder',
    'Why is it still to verify?',
  );
  expect(screen.getByLabelText('Evidence and references')).toBeInTheDocument();
  expect(screen.getByText('No record saved yet')).toBeInTheDocument();
  expect(screen.getByTestId('verdict-history')).toHaveTextContent('History timeline (0)');
  expect(screen.getByTestId('verdict-history-empty')).toHaveTextContent('No history yet.');

  await userEvent.type(screen.getByLabelText('Verdict reason'), 'Need a second source');
  fireEvent.change(screen.getByLabelText('Evidence and references'), {
    target: { value: 'https://example.org/ref' },
  });
  const save = screen.getByRole('button', { name: 'Save verdict record' });
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await waitFor(() => expect(services.assistant.verdictRecords.get('note-1')).not.toBeNull());
  expect(await screen.findByText(/Recorded at/)).toBeInTheDocument();
  expect(toggle).toHaveAttribute('data-recorded', 'true');
  expect(screen.getByTestId('verdict-history')).toHaveTextContent('History timeline (1)');
  expect(screen.getByTestId('verdict-history-item')).toHaveTextContent('To verify');
  expect(screen.getByTestId('verdict-history-item')).toHaveTextContent('1 evidence item');
});

test('VerdictBar 保存结论记录按当前 locale 生成历史摘要', async () => {
  const services = englishServices();
  renderWithServices(
    <VerdictBar noteId="note-locale" verdict="open" onVerdict={vi.fn()} />,
    services,
  );
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  await userEvent.type(screen.getByLabelText('Verdict reason'), 'Need a source');
  await userEvent.click(screen.getByRole('button', { name: 'Save verdict record' }));
  await waitFor(() => expect(services.assistant.verdictRecords.get('note-locale')).not.toBeNull());
  expect(services.assistant.verdictRecords.get('note-locale')?.history[0]?.summary).toBe(
    'Record created: verdict "To verify", with reason',
  );
  expect(await screen.findByTestId('verdict-history-item')).toHaveTextContent(
    'Record created: verdict "To verify", with reason',
  );
});

test('VerdictHistory 英文下展示标题、理由与统计单复数', () => {
  renderWithServices(
    <VerdictHistory
      history={[
        {
          at: '2026-12-30T00:00:00.000Z',
          verdict: 'open',
          reason: '',
          evidence: [],
          annotationCount: 0,
          summary: 'created',
        },
        {
          at: 'not-a-date',
          verdict: 'refuted',
          reason: 'source contradicts',
          evidence: [{ kind: 'manual', text: 'counterexample' }],
          annotationCount: 1,
          summary: 'updated',
        },
        {
          at: '2026-12-29T00:00:00.000Z',
          verdict: 'supported',
          reason: '',
          evidence: [
            { kind: 'manual', text: 'one' },
            { kind: 'manual', text: 'two' },
          ],
          annotationCount: 2,
          summary: 'added',
        },
      ]}
    />,
    englishServices(),
  );

  expect(screen.getByTestId('verdict-history')).toHaveTextContent('History timeline (3)');
  const items = screen.getAllByTestId('verdict-history-item');
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveTextContent('Supported');
  expect(items[0]).toHaveTextContent('2 evidence items');
  expect(items[0]).toHaveTextContent('2 sentence annotations');
  expect(items[1]).toHaveTextContent('Refuted');
  expect(items[1]).toHaveTextContent('Reason: source contradicts');
  expect(items[1]).toHaveTextContent('1 evidence item');
  expect(items[1]).toHaveTextContent('1 sentence annotation');
  expect(items[2]).toHaveTextContent('To verify');
  expect(items[2]).not.toHaveTextContent('evidence');
});

test('SentencePanel 英文下展示标题、空态、错误与标注操作', async () => {
  const services = englishServices();
  await services.assistant.verdictRecords.saveAnnotation('n1', {
    quote: '第一句',
    verdict: 'refuted',
    reason: 'wrong',
  });
  renderWithServices(
    <SentencePanel noteId="n1" body="第一句。第二句。" verdict="open" />,
    services,
  );

  const trigger = screen.getByTestId('sentence-panel-trigger');
  expect(trigger).toHaveTextContent('Sentence annotations · 1');
  await userEvent.click(trigger);
  expect(screen.getByTestId('sentence-panel')).toHaveTextContent('Sentence annotations (1)');
  expect(screen.getByRole('button', { name: 'Annotate selection' })).toBeInTheDocument();
  const item = screen.getByTestId('sentence-item');
  expect(item).toHaveTextContent('Refuted');
  expect(item).toHaveTextContent('Reason: wrong');
  expect(screen.getByRole('button', { name: 'Locate' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();

  await userEvent.click(screen.getByRole('button', { name: 'Annotate selection' }));
  expect(screen.getByTestId('sentence-error')).toHaveTextContent('No editor is available.');
});

test('SentencePanel 英文空态无标注时展示占位说明', async () => {
  renderWithServices(
    <SentencePanel noteId="n1" body="第一句。" verdict="open" />,
    englishServices(),
  );
  await userEvent.click(screen.getByTestId('sentence-panel-trigger'));
  expect(screen.getByTestId('sentence-empty')).toHaveTextContent('No sentence annotations yet.');
});
