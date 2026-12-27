import type { DiagnosticsService, SettingsService } from '@services';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { useState } from 'react';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface ImportPanelProps {
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  config: ConfigFormState;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
}

/** 导入与解析：默认 PDF 引擎、MinerU 本地档位/OCR，以及官方 API 模式与上传授权。 */
export function ImportPanel({ settings, diagnostics, config, onOpenExternal }: ImportPanelProps) {
  const key = useSecretKey(settings, 'mineru');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const values = config.values;
  const official = values?.mineruMode === 'official';

  async function probe(): Promise<void> {
    if (!diagnostics || probeBusy) return;
    setProbeBusy(true);
    setProbeMessage('');
    try {
      const snapshot = await diagnostics.snapshot();
      const mineru = snapshot.services.find((service) => service.id === 'mineru');
      setProbeMessage(
        mineru
          ? `${mineru.name}：${mineru.status === 'ok' ? '正常' : mineru.status === 'warn' ? '异常' : '未启用'} · ${mineru.detail}`
          : '未找到 MinerU 状态',
      );
    } catch (error) {
      setProbeMessage(error instanceof Error ? error.message : '检测失败');
    } finally {
      setProbeBusy(false);
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-import">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">PDF 解析引擎</h3>
          <p className="settings-card__desc">
            内置解析器永远保留作兜底；外部引擎需本机安装 MinerU。
          </p>
        </div>
        {values ? (
          <div className="settings-form-grid">
            <label className="settings-field">
              <span>默认引擎</span>
              <select
                className="input input--select"
                aria-label="默认 PDF 引擎"
                value={values.pdfEngine}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ pdfEngine: event.target.value as typeof values.pdfEngine })
                }
              >
                <option value="builtin">内置解析器</option>
                <option value="auto">自动（探测通过才用 MinerU）</option>
                <option value="mineru">强制 MinerU</option>
              </select>
            </label>
            <label className="settings-field settings-field--wide">
              <span>MinerU 可执行文件路径（留空按 PATH 探测 mineru-kit）</span>
              <input
                className="input"
                aria-label="MinerU 路径"
                placeholder="/opt/homebrew/bin/mineru-kit"
                value={values.mineruBin}
                disabled={config.saving}
                onChange={(event) => config.update({ mineruBin: event.target.value })}
              />
            </label>
            <label className="settings-field">
              <span>解析档位</span>
              <select
                className="input input--select"
                aria-label="MinerU 档位"
                value={values.mineruTier}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ mineruTier: event.target.value as typeof values.mineruTier })
                }
              >
                <option value="flash">flash（最快）</option>
                <option value="basic">basic</option>
                <option value="standard">standard（默认）</option>
                <option value="advanced">advanced（最精确）</option>
              </select>
            </label>
            <label className="settings-field">
              <span>OCR 模式</span>
              <select
                className="input input--select"
                aria-label="MinerU OCR 模式"
                value={values.mineruOcrMode}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({
                    mineruOcrMode: event.target.value as typeof values.mineruOcrMode,
                  })
                }
              >
                <option value="auto">auto（自动，文本层更快）</option>
                <option value="txt">txt（文本层优先）</option>
                <option value="ocr">ocr（强制 OCR，质量优先）</option>
              </select>
            </label>
          </div>
        ) : (
          <p className="settings-hint">
            {config.loading ? '正在读取配置…' : config.error || '当前环境不支持读取 config.toml'}
          </p>
        )}
        <p className="settings-hint">
          文本层 PDF 选 auto 明显更快；扫描件或需要找回漏句时选强制 OCR。当前默认 ocr
          保持既有质量口径。
        </p>
        <p className="settings-hint" data-testid="mineru-version-hint">
          支持 MinerU 1.x–4.x；版本过低、超出区间或无法识别时请手动升级
          mineru-kit（应用不会自动下载或联网检查版本）。
        </p>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">MinerU 官方 API（mineru-kit --remote）</h3>
          <p className="settings-card__desc">
            与本机已安装的 mineru-kit 配合，经官方远程解析接口处理大文档；提交后云端排队解析并回传
            zip。
          </p>
        </div>
        {values ? (
          <>
            <div className="settings-choice-row" role="radiogroup" aria-label="MinerU 运行方式">
              <button
                type="button"
                role="radio"
                aria-checked={values.mineruMode === 'local'}
                className="settings-choice"
                onClick={() => config.update({ mineruMode: 'local' })}
              >
                本地解析
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={official}
                className="settings-choice"
                onClick={() => config.update({ mineruMode: 'official' })}
              >
                官方 API
              </button>
            </div>
            {official ? (
              <label className="settings-switch settings-switch--warning">
                <input
                  type="checkbox"
                  aria-label="允许上传文档到 mineru.net"
                  checked={values.mineruUploadConsent}
                  onChange={(event) => config.update({ mineruUploadConsent: event.target.checked })}
                />
                <span>
                  <span className="settings-switch__title">允许上传文档到 mineru.net</span>
                  <span className="settings-switch__desc">
                    官方精准解析 API 单文件 ≤200MB、≤600 页，每天约 2000 页优先额度；超出 200MB
                    会提前拒绝，不会自动回退到本地上传。不勾选授权无法保存官方模式。
                  </span>
                </span>
              </label>
            ) : null}
          </>
        ) : null}
        {settings ? (
          <div className="settings-key-block">
            <p className="settings-key-status" data-testid="mineru-key-status">
              MinerU API Key：{keyStatusLabel(key.status)}
            </p>
            <form
              className="settings-key-form"
              onSubmit={(event) => {
                event.preventDefault();
                void key.save();
              }}
            >
              <input
                id="mineru-api-key"
                className="input"
                type="password"
                aria-label="MinerU API Key"
                autoComplete="off"
                spellCheck={false}
                placeholder="粘贴 mineru.net API Token"
                value={key.draft}
                disabled={key.busy}
                onChange={(event) => key.setDraft(event.target.value)}
              />
              <div className="settings-key-actions">
                <button
                  type="submit"
                  className="button button--ghost"
                  disabled={key.busy || key.draft.trim() === ''}
                >
                  保存 Key
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  disabled={key.busy || key.status !== 'configured'}
                  onClick={() => void key.clear()}
                >
                  清除 Key
                </button>
              </div>
            </form>
            <p className="settings-hint settings-message" role="status">
              {key.message ||
                'Token 保存于本地凭据文件，调用时由 Rust 侧注入 MINERU_API_KEY 环境变量，不进入 argv。'}
            </p>
          </div>
        ) : null}
        {diagnostics ? (
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--ghost"
              disabled={probeBusy}
              onClick={() => void probe()}
            >
              {probeBusy ? '检测中…' : '检测 MinerU'}
            </button>
            {probeMessage ? (
              <span className="settings-hint" role="status">
                {probeMessage}
              </span>
            ) : null}
          </div>
        ) : null}
        {values ? (
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--accent"
              disabled={config.saving}
              onClick={() => void config.save()}
            >
              {config.saving ? '保存中…' : '保存解析配置'}
            </button>
            {config.error ? (
              <ErrorBanner
                message={config.error}
                code={config.errorCode}
                onHelp={errorHelpHandler(config.errorCode, onOpenExternal)}
              />
            ) : null}
            {config.message ? (
              <span className="settings-hint" role="status">
                {config.message}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
