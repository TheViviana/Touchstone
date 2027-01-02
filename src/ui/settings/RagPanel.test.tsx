import type { AppConfigValues, RagAdminService } from '@services';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { ConfigFormState } from './useConfigForm';
import { RagPanel } from './RagPanel';

const VALUES: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  imageEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'standard',
  mineruOcrMode: 'ocr',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
  imageUrl: '',
  imageModel: '',
  imageSize: '1024x1024',
  imageCount: 1,
  imageTimeoutMs: 120000,
  ttsUrl: '',
  ttsModel: '',
  ttsVoice: 'alloy',
  ttsSpeed: 1,
  ttsFormat: 'mp3',
  sttUrl: '',
  sttModel: '',
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

function form(update = vi.fn()): ConfigFormState {
  return {
    values: VALUES,
    saving: false,
    message: '',
    update,
  } as unknown as ConfigFormState;
}

test('RAG 面板：引擎与检索参数改动即写回配置', () => {
  const update = vi.fn();
  render(<RagPanel config={form(update)} />);

  fireEvent.change(screen.getByLabelText('检索引擎'), { target: { value: 'external' } });
  expect(update).toHaveBeenCalledWith({ ragEngine: 'external' });

  fireEvent.change(screen.getByLabelText('召回块数上限'), { target: { value: '12' } });
  expect(update).toHaveBeenCalledWith({ ragTopn: 12 });

  fireEvent.change(screen.getByLabelText('候选池大小'), { target: { value: '60' } });
  expect(update).toHaveBeenCalledWith({ ragPool: 60 });

  fireEvent.change(screen.getByLabelText('相关度阈值'), { target: { value: '0.3' } });
  expect(update).toHaveBeenCalledWith({ ragMinScore: 0.3 });

  fireEvent.click(screen.getByLabelText('启用重排'));
  expect(update).toHaveBeenCalledWith({ ragRerank: true });

  fireEvent.change(screen.getByLabelText('重排模型'), { target: { value: 'rerank-x' } });
  expect(update).toHaveBeenCalledWith({ ragRerankModel: 'rerank-x' });

  fireEvent.change(screen.getByLabelText('上下文检索'), { target: { value: 'model' } });
  expect(update).toHaveBeenCalledWith({ ragContextual: 'model' });

  fireEvent.change(screen.getByLabelText('引用核验'), { target: { value: 'advisory' } });
  expect(update).toHaveBeenCalledWith({ ragSelfCheck: 'advisory' });

  fireEvent.change(screen.getByLabelText('长期回忆召回方式'), { target: { value: 'vector' } });
  expect(update).toHaveBeenCalledWith({ assistantMemory: 'vector' });

  fireEvent.click(screen.getByLabelText('启用本地隐私网关'));
  expect(update).toHaveBeenCalledWith({ privacyRedact: true });

  fireEvent.click(screen.getByLabelText('启用受控工具调用'));
  expect(update).toHaveBeenCalledWith({ agentTools: true });
});

test('RAG 面板：内置维护动作把结果摘要显示给用户', async () => {
  const reload = vi.fn(async () => ({ reloaded: true, loadedFp: 'abc' }));
  const rebuild = vi.fn(async () => ({
    exitCode: 0,
    docs: 2,
    chunks: 9,
    dim: 1024,
    elapsedMs: 35,
  }));
  const ragAdmin = { reload, rebuild } as unknown as RagAdminService;
  render(<RagPanel config={form()} ragAdmin={ragAdmin} />);

  await userEvent.click(screen.getByTestId('rag-reload'));
  expect(await screen.findByText('索引已重载（指纹 abc）')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('rag-rebuild'));
  expect(
    await screen.findByText('索引重建完成：2 篇 / 9 块 / 1024 维，耗时 35 ms'),
  ).toBeInTheDocument();
});

test('索引重建失败可重试：显示重试按钮并重新发起重建', async () => {
  const rebuild = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error('嵌入服务繁忙'), { code: 'LLM_UNAVAILABLE', retryable: true }),
    )
    .mockResolvedValueOnce({ exitCode: 0, docs: 1, chunks: 2, dim: 1024 });
  render(<RagPanel config={form()} ragAdmin={{ rebuild } as unknown as RagAdminService} />);

  await userEvent.click(screen.getByTestId('rag-rebuild'));
  const rebuildAlert = await screen.findByRole('alert');
  expect(rebuildAlert).toHaveTextContent('模型服务暂不可用');
  expect(rebuildAlert).toHaveTextContent('嵌入服务繁忙');
  expect(screen.getByTestId('error-code')).toHaveTextContent('LLM_UNAVAILABLE');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText(/索引重建完成/);
  expect(rebuild).toHaveBeenCalledTimes(2);
});

test('不可重试的索引重建失败不显示重试按钮', async () => {
  const rebuild = vi.fn().mockRejectedValue(new Error('配置缺失'));
  render(<RagPanel config={form()} ragAdmin={{ rebuild } as unknown as RagAdminService} />);

  await userEvent.click(screen.getByTestId('rag-rebuild'));
  const configAlert = await screen.findByRole('alert');
  expect(configAlert).toHaveTextContent('重建失败');
  expect(configAlert).toHaveTextContent('配置缺失');
  expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();
});

test('连接失败可重试：重试后重新查询状态', async () => {
  const status = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error('桥未启动'), { code: 'RAG_UNAVAILABLE', retryable: true }),
    )
    .mockResolvedValueOnce({
      chunks: 3,
      dim: 8,
      indexVersion: '1',
      builtAt: 'now',
      drift: false,
      strategy: 'bm25',
      loadMs: 1,
    });
  render(<RagPanel config={form()} knowledge={{ status } as never} />);

  await userEvent.click(screen.getByRole('button', { name: '测试连接' }));
  const connectAlert = await screen.findByRole('alert');
  expect(connectAlert).toHaveTextContent('检索服务暂不可用');
  expect(connectAlert).toHaveTextContent('桥未启动');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('连接成功')).toBeInTheDocument();
  expect(status).toHaveBeenCalledTimes(2);
});

test('索引重载失败可重试：重试后重新加载并显示指纹', async () => {
  const reload = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error('桥忙'), { code: 'RAG_UNAVAILABLE', retryable: true }),
    )
    .mockResolvedValueOnce({ reloaded: true, loadedFp: 'fp-2' });
  render(<RagPanel config={form()} ragAdmin={{ reload } as unknown as RagAdminService} />);

  await userEvent.click(screen.getByTestId('rag-reload'));
  const reloadAlert = await screen.findByRole('alert');
  expect(reloadAlert).toHaveTextContent('检索服务暂不可用');
  expect(reloadAlert).toHaveTextContent('桥忙');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByText('索引已重载（指纹 fp-2）')).toBeInTheDocument();
  expect(reload).toHaveBeenCalledTimes(2);
});

test('RAG 面板：状态区显示索引块数与加载耗时', async () => {
  const status = vi.fn(async () => ({
    chunks: 100000,
    dim: 1024,
    indexVersion: '1',
    builtAt: '2026-12-25T00:00:00.000Z',
    drift: false,
    strategy: 'bm25+vector',
    loadMs: 123,
  }));
  render(<RagPanel config={form()} knowledge={{ status } as never} />);

  await userEvent.click(screen.getByRole('button', { name: '测试连接' }));
  expect(await screen.findByText('100000')).toBeInTheDocument();
  expect(screen.getByText('索引加载耗时').nextElementSibling).toHaveTextContent('123 ms');
});

test('内置引擎隐藏旧 RAG2 桥字段，切到 external 后才显示并可编辑', () => {
  const update = vi.fn();
  const { rerender } = render(<RagPanel config={form(update)} />);
  expect(screen.queryByLabelText('RAG2 桥地址')).not.toBeInTheDocument();
  expect(screen.getByText(/旧桥相关字段已隐藏/)).toBeInTheDocument();

  rerender(<RagPanel config={{ ...form(update), values: { ...VALUES, ragEngine: 'external' } }} />);
  fireEvent.change(screen.getByLabelText('RAG2 桥地址'), {
    target: { value: 'http://127.0.0.1:9010' },
  });
  fireEvent.change(screen.getByLabelText('索引重建脚本目录'), { target: { value: '/tools' } });
  fireEvent.change(screen.getByLabelText('Python 解释器'), { target: { value: 'python3.12' } });
  expect(update).toHaveBeenCalledWith({ ragUrl: 'http://127.0.0.1:9010' });
  expect(update).toHaveBeenCalledWith({ ragToolsDir: '/tools' });
  expect(update).toHaveBeenCalledWith({ ragPython: 'python3.12' });
});

test('重建失败横幅带查看帮助与脱敏详情，点击跳到对应排障锚点', async () => {
  const onOpenExternal = vi.fn();
  const rebuild = vi.fn(async () => {
    throw Object.assign(new Error('打开 /Users/alice/tools/rebuild.py 失败'), {
      code: 'FILE_NOT_FOUND',
    });
  });
  render(
    <RagPanel
      config={form()}
      ragAdmin={{ rebuild } as unknown as RagAdminService}
      onOpenExternal={onOpenExternal}
    />,
  );
  await userEvent.click(screen.getByTestId('rag-rebuild'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('FILE_NOT_FOUND');
  expect(alert).toHaveTextContent('文件不存在');
  expect(alert).toHaveTextContent('<home>/tools/rebuild.py');
  expect(alert).not.toHaveTextContent('/Users/alice');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(
    'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#文件与工作区',
  );
});
