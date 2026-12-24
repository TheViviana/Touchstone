import type { SettingsService } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { loadTranslateSettings } from '../reading/translate-settings';
import { SettingsButton } from './SettingsButton';

beforeEach(() => {
  window.localStorage.clear();
});

test('设置入口在左下角：点开是翻译设置，Esc 与点外部都能收起', async () => {
  render(<SettingsButton />);

  const trigger = screen.getByRole('button', { name: '设置' });
  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toHaveTextContent('翻译方式');

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
});

test('切换翻译方式与目标语言立即落盘', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  await userEvent.click(screen.getByRole('radio', { name: /联网翻译/ }));
  expect(loadTranslateSettings().mode).toBe('online');

  await userEvent.selectOptions(screen.getByLabelText('目标语言'), '日文');
  expect(loadTranslateSettings().targetLang).toBe('日文');
  expect(screen.getByLabelText('目标语言')).toHaveValue('日文');
});

function fakeSettings(initial: 'configured' | 'missing') {
  let configured = initial === 'configured';
  const settings: SettingsService = {
    llmKeyStatus: vi.fn(async () => (configured ? 'configured' : 'missing')),
    saveLlmKey: vi.fn(async () => {
      configured = true;
    }),
    clearLlmKey: vi.fn(async () => {
      configured = false;
    }),
  };
  return settings;
}

test('未配置 Key 时禁用 AI 翻译并提示；保存后启用，清除后再次禁用', async () => {
  const settings = fakeSettings('missing');
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  expect(await screen.findByTestId('llm-key-status')).toHaveTextContent('oMLX API Key：未配置');
  const ai = screen.getByRole('radio', { name: /AI 翻译/ });
  expect(ai).toBeDisabled();
  expect(screen.getByText(/需先在下方「模型与密钥」保存 oMLX API Key/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '清除' })).toBeDisabled();

  await userEvent.type(screen.getByLabelText('oMLX API Key'), 'sk-test-key');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(screen.getByTestId('llm-key-status')).toHaveTextContent('已配置'));
  expect(settings.saveLlmKey).toHaveBeenCalledWith('sk-test-key');
  expect(ai).toBeEnabled();
  expect(screen.getByLabelText('oMLX API Key')).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('API Key 已保存到本地凭据文件');

  await userEvent.click(screen.getByRole('button', { name: '清除' }));
  await waitFor(() => expect(screen.getByTestId('llm-key-status')).toHaveTextContent('未配置'));
  expect(settings.clearLlmKey).toHaveBeenCalledTimes(1);
  expect(ai).toBeDisabled();
});

test('本地凭据读取失败时禁用 AI 翻译，保存失败在浮层内提示原因', async () => {
  const settings: SettingsService = {
    llmKeyStatus: vi.fn(async () => {
      throw new Error('无法读取');
    }),
    saveLlmKey: vi.fn(async () => {
      throw new Error('无法访问本地 API Key 存储（写入）：denied');
    }),
    clearLlmKey: vi.fn(async () => undefined),
  };
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  expect(await screen.findByTestId('llm-key-status')).toHaveTextContent('读取失败');
  expect(screen.getByRole('radio', { name: /AI 翻译/ })).toBeDisabled();
  expect(screen.getByText(/无法读取本地 API Key 存储/)).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('oMLX API Key'), 'sk-test');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    '无法访问本地 API Key 存储（写入）：denied',
  );
});

test('注入诊断服务后设置浮层显示系统状态与诊断分区', async () => {
  const diagnostics = {
    snapshot: vi.fn(async () => ({
      services: [
        {
          id: 'rag' as const,
          name: 'RAG2 桥',
          status: 'ok' as const,
          detail: '已连接，索引一致（8 块）',
        },
        { id: 'llm' as const, name: 'oMLX', status: 'ok' as const, detail: '可用' },
        {
          id: 'mineru' as const,
          name: 'MinerU',
          status: 'off' as const,
          detail: '未启用（使用内置解析器）',
        },
      ],
      index: { chunks: 8, drift: false, detail: '索引一致（8 块）' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-24T12:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] })),
  };
  render(<SettingsButton diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  expect(await screen.findByTestId('service-health-rag')).toHaveTextContent('RAG2 桥：正常');
  expect(screen.getByTestId('workspace-path')).toHaveTextContent('/tmp/ws');
  expect(screen.getByTestId('rebuild-db')).toBeInTheDocument();
});
