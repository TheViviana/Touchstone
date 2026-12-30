/**
 * 文章关联栏：打开笔记后右栏显示的七段信息。
 *
 * 双链 / 二度关联 / 标签 / 简介 / 主要概念 / 未链接提及 / 图谱分析，
 * 全部由知识索引与正文派生；概念解释是本栏唯一可写的数据。
 */
import type { KnowledgeIndex } from '@kernel';
import { articleSummary, buildArticleInsights, extractInlineTags } from '@kernel';
import type { ConceptNotesService } from '@services';
import type { ReactNode } from 'react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useT } from '../i18n/locale-context';
import { ConceptsPanel } from './ConceptsPanel';
import { LocalGraphPanel } from './LocalGraphPanel';

interface ArticleRailNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
  /** 用户手写的文章简介；缺省时按正文自动摘要。 */
  summary?: string;
}

export interface ArticleRailProps {
  note: ArticleRailNote;
  knowledge: KnowledgeIndex;
  /** 返回栈顶的笔记标题；没有历史时为 null。 */
  backTitle: string | null;
  onOpenNote(noteId: string): void;
  onOpenTag(tag: string): void;
  onBack(): void;
  /** 组合根注入的概念落盘服务；未注入时概念面板用内存态。 */
  concepts?: ConceptNotesService;
  /** 保存手写简介；传 undefined 恢复自动摘要。未注入时简介只读。 */
  onSummaryChange?(summary: string | undefined): void;
  /** 追加手动标签到标签列表末尾的圆圈加号按钮；未注入时不显示添加按钮。 */
  onTagAdd?(tag: string): void;
}

interface SectionProps {
  title: string;
  count?: number;
  hint?: string;
  children: ReactNode;
}

function Section({ title, count, hint, children }: SectionProps) {
  return (
    <section className="rail-sec" aria-label={title}>
      <h3 className="rail-sec__title">
        {title}
        {count !== undefined && <span className="rail-sec__count">{count}</span>}
      </h3>
      {hint && <p className="rail-sec__hint">{hint}</p>}
      {children}
    </section>
  );
}

/** 简介支持手写覆盖与恢复自动摘要：编辑态只改草稿，点保存才写回笔记。 */
function SummaryBlock({
  custom,
  auto,
  onSummaryChange,
}: {
  custom: string | undefined;
  auto: string;
  onSummaryChange?: (summary: string | undefined) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const hasCustom = custom !== undefined && custom.trim() !== '';
  const effective = hasCustom ? custom : auto;

  const startEdit = () => {
    setDraft(effective);
    setEditing(true);
  };
  const save = () => {
    const trimmed = draft.trim();
    onSummaryChange?.(trimmed === '' ? undefined : trimmed);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="rail-summary-edit">
        <textarea
          className="rail-summary__input"
          aria-label={t('knowledge.article.editSummaryAria')}
          rows={4}
          maxLength={600}
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="rail-summary__actions">
          <button type="button" className="button rail-summary__btn" onClick={save}>
            {t('common.save')}
          </button>
          <button
            type="button"
            className="button rail-summary__btn"
            onClick={() => setEditing(false)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rail-summary-view">
      {effective ? (
        <p className="rail-summary">{effective}</p>
      ) : (
        <p className="rail-empty">{t('knowledge.article.emptySummary')}</p>
      )}
      {onSummaryChange && (
        <div className="rail-summary__actions">
          <button
            type="button"
            className="rail-summary__link rail-summary__link--accent"
            aria-label={t('knowledge.article.editSummaryAria')}
            onClick={startEdit}
          >
            {t('knowledge.article.editSummary')}
          </button>
          {hasCustom && (
            <button
              type="button"
              className="rail-summary__link"
              onClick={() => onSummaryChange(undefined)}
            >
              {t('knowledge.article.restoreSummary')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ArticleRail({
  note,
  knowledge,
  backTitle,
  onOpenNote,
  onOpenTag,
  onBack,
  concepts,
  onSummaryChange,
  onTagAdd,
}: ArticleRailProps) {
  const t = useT();
  const deferredBody = useDeferredValue(note.body);
  const insights = useMemo(() => buildArticleInsights(knowledge, note.id), [knowledge, note.id]);
  const summary = useMemo(() => articleSummary(deferredBody), [deferredBody]);
  const tags = useMemo(
    () => [...new Set([...note.tags, ...extractInlineTags(deferredBody)])],
    [note.tags, deferredBody],
  );
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  const closeTagEditor = () => {
    setAddingTag(false);
    setTagDraft('');
  };
  const submitTag = () => {
    const tag = tagDraft.trim().replace(/^#+/, '').trim();
    if (tag === '' || !onTagAdd) return;
    onTagAdd(tag);
    closeTagEditor();
  };

  return (
    <div className="rail-article" role="region" aria-label={t('knowledge.article.region')}>
      {backTitle && (
        <button
          type="button"
          className="rail-article__back"
          aria-label={t('knowledge.article.backAria')}
          title={t('knowledge.article.backTitle', { title: backTitle })}
          onClick={onBack}
        >
          <span aria-hidden="true">←</span>
          {backTitle}
        </button>
      )}
      <Section
        title={t('knowledge.section.outgoing')}
        count={insights.outgoing.length + insights.backlinks.length}
      >
        <p className="rail-sub">
          {t('knowledge.article.outgoingCount', { count: insights.outgoing.length })}
        </p>
        {insights.outgoing.length === 0 ? (
          <p className="rail-empty">{t('knowledge.article.emptyOutgoing')}</p>
        ) : (
          <ul className="rail-links">
            {insights.outgoing.map((item) => (
              <li key={`${item.targetId}-${item.line}`}>
                <button
                  type="button"
                  className="rail-link"
                  onClick={() => onOpenNote(item.targetId)}
                >
                  <span className="rail-link__title">{item.title}</span>
                  {(item.heading || item.alias) && (
                    <span className="rail-link__meta">
                      {item.heading ? `#${item.heading}` : item.alias}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="rail-sub">
          {t('knowledge.article.backlinkCount', { count: insights.backlinks.length })}
        </p>
        {insights.backlinks.length === 0 ? (
          <p className="rail-empty">{t('knowledge.article.emptyBacklinks')}</p>
        ) : (
          <ul className="rail-links">
            {insights.backlinks.map((item) => (
              <li key={`${item.sourceId}-${item.line}`}>
                <button
                  type="button"
                  className="rail-link"
                  onClick={() => onOpenNote(item.sourceId)}
                >
                  <span className="rail-link__title">
                    {item.sourceTitle || t('knowledge.article.untitledNote')}
                  </span>
                  <span className="rail-link__meta">{item.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={t('knowledge.section.secondDegree')}
        count={insights.secondDegree.length}
        hint={t('knowledge.article.secondDegreeHint')}
      >
        {insights.secondDegree.length === 0 ? (
          <p className="rail-empty">{t('knowledge.article.emptySecondDegree')}</p>
        ) : (
          <ul className="rail-links">
            {insights.secondDegree.map((item) => (
              <li key={item.id}>
                <button type="button" className="rail-link" onClick={() => onOpenNote(item.id)}>
                  <span className="rail-link__title">{item.title}</span>
                  {item.via && (
                    <span className="rail-link__meta">
                      {t('knowledge.article.via', { via: item.via })}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('knowledge.section.tags')} count={tags.length}>
        <div className="rail-tags-row">
          {tags.length === 0 ? (
            <p className="rail-empty">{t('knowledge.article.emptyTags')}</p>
          ) : (
            <div className="rail-tags">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="rail-tag"
                  aria-label={t('knowledge.article.filterTagAria', { tag })}
                  onClick={() => onOpenTag(tag)}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
          {onTagAdd && (
            <button
              type="button"
              className="rail-tag-add"
              aria-label={t('knowledge.article.addTag')}
              title={t('knowledge.article.addTag')}
              onClick={() => setAddingTag(true)}
            >
              <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true">
                <path
                  d="M4.5 1.25v6.5M1.25 4.5h6.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>
        {addingTag && onTagAdd && (
          <form
            className="rail-tag-form"
            onSubmit={(event) => {
              event.preventDefault();
              submitTag();
            }}
          >
            <input
              className="input rail-tag-form__input"
              aria-label={t('knowledge.article.newTagAria')}
              placeholder={t('knowledge.article.newTagPlaceholder')}
              maxLength={48}
              autoFocus
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
            />
            <button
              type="submit"
              className="button rail-summary__btn"
              disabled={tagDraft.trim() === ''}
            >
              {t('knowledge.action.add')}
            </button>
            <button type="button" className="button rail-summary__btn" onClick={closeTagEditor}>
              {t('common.cancel')}
            </button>
          </form>
        )}
      </Section>

      <Section title={t('knowledge.section.summary')}>
        <SummaryBlock
          key={note.id}
          custom={note.summary}
          auto={summary}
          {...(onSummaryChange ? { onSummaryChange } : {})}
        />
      </Section>

      <Section title={t('knowledge.section.concepts')}>
        <ConceptsPanel noteId={note.id} {...(concepts ? { concepts } : {})} />
      </Section>

      <Section
        title={t('knowledge.section.mentions')}
        count={insights.mentions.length}
        hint={t('knowledge.article.mentionsHint')}
      >
        {insights.mentions.length === 0 ? (
          <p className="rail-empty">{t('knowledge.article.emptyMentions')}</p>
        ) : (
          <ul className="rail-links">
            {insights.mentions.map((item) => (
              <li key={item.noteId}>
                <button type="button" className="rail-link" onClick={() => onOpenNote(item.noteId)}>
                  <span className="rail-link__title">{item.title}</span>
                  <span className="rail-link__meta">
                    {t('knowledge.article.mentionCount', { count: item.count })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('knowledge.section.graph')}>
        <LocalGraphPanel graph={insights.graph} onOpenNote={onOpenNote} />
      </Section>
    </div>
  );
}
