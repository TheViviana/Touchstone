import type { SkillItem } from '@services';
import { useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { useServices } from '../shell/services-context';
import { useSkills } from '../assistant/useAssistantLibrary';

/** 全局技能库：可手工添加或导入 .md，写作与对话界面选择条均可启用本次技能。 */
export function SkillsPanel() {
  const { skillLibrary } = useServices().assistant;
  const skills = useSkills();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function editSkill(skill: SkillItem): void {
    setEditingId(skill.id);
    setName(skill.name);
    setDescription(skill.description);
    setContent(skill.content);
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

  function saveSkill(): void {
    try {
      const saved = skillLibrary.save({
        ...(editingId ? { id: editingId } : {}),
        name,
        description,
        content,
      });
      setEditingId(saved.id);
      setMessage(`已保存技能「${saved.name}」，可在任意界面的选择条启用。`);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请检查名称和内容');
    }
  }

  function importSkill(filename: string, text: string): void {
    try {
      const saved = skillLibrary.importMarkdown(filename, text);
      editSkill(saved);
      setMessage(`已从 ${filename} 导入技能「${saved.name}」。`);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败');
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-skills">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">技能库（{skills.length} 个）</h3>
          <p className="settings-card__desc">
            技能是跨界面通用的长期操作说明：在「笔记、编辑与导入」的 AI
            写作或「向知识库提问」的选择条/斜杠菜单里挑一个技能，仅对本次生成/提问生效。内置技能随应用提供、只读；也可手工添加与导入
            .md（frontmatter 可写
            name/description）。选中「头脑风暴」时问答允许不依赖知识库资料直接作答。
          </p>
        </div>
        <ul className="settings-list" data-testid="skill-list">
          {skills.map((skill) => (
            <li key={skill.id} className="settings-list__item" data-testid="skill-item">
              <div className="settings-list__body">
                <strong>
                  {skill.name}
                  {skill.source === 'import' ? ' · 导入' : ''}
                  {skill.source === 'builtin' ? ' · 内置' : ''}
                </strong>
                <span className="settings-hint">
                  {skill.description || skill.content.slice(0, 80)}
                </span>
              </div>
              <div className="settings-list__actions">
                {skill.source === 'builtin' ? (
                  <span className="settings-hint">只读</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => editSkill(skill)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="skill-delete"
                      onClick={() => {
                        skillLibrary.remove(skill.id);
                        if (editingId === skill.id) resetForm();
                      }}
                    >
                      删除
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="skill-new"
            onClick={resetForm}
          >
            新建技能
          </button>
          <MarkdownImportButton
            label="导入 .md 技能"
            testId="skill-import"
            onImport={importSkill}
          />
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>技能名称</span>
            <input
              className="input"
              aria-label="技能名称"
              data-testid="skill-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>用途说明（可选）</span>
            <input
              className="input"
              aria-label="技能说明"
              data-testid="skill-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>技能内容</span>
            <textarea
              className="input"
              rows={5}
              aria-label="技能内容"
              data-testid="skill-content"
              placeholder="例如：引用规范、输出结构、术语表或固定检查清单…"
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="skill-save"
            onClick={saveSkill}
          >
            {editingId ? '保存修改' : '保存技能'}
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
    </div>
  );
}
