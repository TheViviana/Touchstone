import type { AssistantScope, LibraryPrompt } from '@services';
import { useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { useServices } from '../shell/services-context';
import { PromptVariablesCard } from './PromptVariablesCard';
import { useScopeMemories, useScopePrompts } from '../assistant/useAssistantLibrary';

const SCOPES: ReadonlyArray<{ id: AssistantScope; label: string }> = [
  { id: 'editor', label: '笔记、编辑与导入' },
  { id: 'chat', label: '向知识库提问并查看引用' },
];

/** 两套界面各自的长期提示词库与回忆：可手工新增、导入 .md、多条维护，界面中每次可单独选用。 */
export function PromptsPanel() {
  const { promptLibrary, memoryStore } = useServices().assistant;
  const [scope, setScope] = useState<AssistantScope>('editor');
  const prompts = useScopePrompts(scope);
  const memories = useScopeMemories(scope);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [memoryDraft, setMemoryDraft] = useState('');

  function switchScope(next: AssistantScope): void {
    setScope(next);
    setEditingId(null);
    setName('');
    setDescription('');
    setContent('');
    setMessage('');
    setError('');
  }

  function editPrompt(prompt: LibraryPrompt): void {
    setEditingId(prompt.id);
    setName(prompt.name);
    setDescription(prompt.description);
    setContent(prompt.content);
    setMessage('');
    setError('');
  }

  function resetForm(): void {
    setEditingId(null);
    setName('');
    setDescription('');
    setContent('');
    setMessage('');
    setError('');
  }

  function savePrompt(): void {
    try {
      const saved = promptLibrary.save(scope, {
        ...(editingId ? { id: editingId } : {}),
        name,
        description,
        content,
      });
      setEditingId(saved.id);
      setMessage(`已保存「${saved.name}」，对应界面可在选择条中直接选用。`);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请检查名称和内容');
    }
  }

  function importPrompt(filename: string, text: string): void {
    try {
      const saved = promptLibrary.importMarkdown(scope, filename, text);
      editPrompt(saved);
      setMessage(`已从 ${filename} 导入「${saved.name}」。`);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败');
    }
  }

  function collectMemory(): void {
    const saved = memoryStore.collect(scope, memoryDraft);
    if (!saved) {
      setError('回忆内容不能为空');
      return;
    }
    setMemoryDraft('');
    setError('');
    setMessage('已收集到回忆，下一次生成/提问会自动附带。');
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-prompts">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">长期提示词与回忆</h3>
          <p className="settings-card__desc">
            两套界面各自维护独立资料库：提示词可添加多条、导入
            .md，每次在写作或对话界面单独选用一条；回忆由界面使用后自动生成，也可手动收集。
          </p>
        </div>
        <div className="settings-inline-actions" role="tablist" aria-label="资料库作用范围">
          {SCOPES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className={`button ${scope === item.id ? 'button--accent' : 'button--ghost'}`}
              data-testid={`prompts-scope-${item.id}`}
              aria-selected={scope === item.id}
              onClick={() => switchScope(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">内置提示词（{prompts.length} 条）</h3>
          <p className="settings-card__desc">
            当前作用范围：{SCOPES.find((item) => item.id === scope)?.label}
            。编辑已有提示词或新建后保存。
          </p>
        </div>
        <ul className="settings-list" data-testid="prompt-list">
          {prompts.map((prompt) => (
            <li key={prompt.id} className="settings-list__item" data-testid="prompt-item">
              <div className="settings-list__body">
                <strong>
                  {prompt.name}
                  {prompt.source === 'import' ? ' · 导入' : ''}
                </strong>
                <span className="settings-hint">
                  {prompt.description || prompt.content.slice(0, 80)}
                </span>
              </div>
              <div className="settings-list__actions">
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => editPrompt(prompt)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => {
                    promptLibrary.remove(scope, prompt.id);
                    if (editingId === prompt.id) resetForm();
                  }}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="prompt-new"
            onClick={resetForm}
          >
            新建提示词
          </button>
          <MarkdownImportButton
            label="导入 .md 提示词"
            testId="prompt-import"
            onImport={importPrompt}
          />
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>提示词名称</span>
            <input
              className="input"
              aria-label="提示词名称"
              data-testid="prompt-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>用途说明（可选）</span>
            <input
              className="input"
              aria-label="提示词说明"
              data-testid="prompt-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>提示词内容</span>
            <textarea
              className="input"
              rows={5}
              aria-label="提示词内容"
              data-testid="prompt-content"
              placeholder="长期生效的生成约束，例如：保留原文事实与引用，只输出正文…"
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="prompt-save"
            onClick={savePrompt}
          >
            {editingId ? '保存修改' : '保存新提示词'}
          </button>
          {editingId ? (
            <button type="button" className="button button--ghost" onClick={resetForm}>
              取消编辑
            </button>
          ) : null}
          {message ? (
            <span className="settings-hint" role="status">
              {message}
            </span>
          ) : null}
          {error ? (
            <span className="inline-error" role="alert">
              {error}
            </span>
          ) : null}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">回忆（{memories.length} 条）</h3>
          <p className="settings-card__desc">
            自动回忆随当前笔记或最近一次对话更新；收集的回忆会累积并在下一次生成/提问时附带（最多 12
            条，保存在工作区
            assistant/memories.json；开启向量召回后按问题取回，嵌入不可用时回退关键词）。
          </p>
        </div>
        <ul className="settings-list" data-testid="memory-list">
          {memories.map((memory) => (
            <li key={memory.id} className="settings-list__item" data-testid="memory-item">
              <div className="settings-list__body">
                <strong>{memory.source === 'auto' ? '自动回忆' : '收集回忆'}</strong>
                <span className="settings-hint">{memory.text}</span>
              </div>
              <div className="settings-list__actions">
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => memoryStore.remove(scope, memory.id)}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          <input
            className="input"
            aria-label="添加回忆"
            data-testid="memory-input"
            placeholder="手动收集一条长期回忆，例如：我偏好先结论后证据"
            value={memoryDraft}
            onChange={(event) => setMemoryDraft(event.target.value)}
          />
          <button
            type="button"
            className="button button--ghost"
            data-testid="memory-add"
            onClick={collectMemory}
          >
            添加回忆
          </button>
        </div>
      </section>

      <PromptVariablesCard />
    </div>
  );
}
