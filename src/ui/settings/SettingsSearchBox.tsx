import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react';
import { useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import type { SettingsSearchResult } from './settings-search';

export interface SettingsSearchGroup {
  label: string;
  items: readonly SettingsSearchResult[];
}

export interface SettingsSearchBoxProps {
  inputRef: RefObject<HTMLInputElement | null>;
  wrapRef: RefObject<HTMLDivElement | null>;
  query: string;
  open: boolean;
  groups: readonly SettingsSearchGroup[];
  activeId: string | null;
  onQueryChange: (value: string) => void;
  onFocus: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onClear: () => void;
  onPick: (result: SettingsSearchResult) => void;
}

function HighlightedPath({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === '') return <>{text}</>;
  const haystack = text.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let start = 0;
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    if (index > start) parts.push(text.slice(start, index));
    parts.push(
      <mark key={`${index}-${needle}`} className="settings-search-mark">
        {text.slice(index, index + needle.length)}
      </mark>,
    );
    start = index + needle.length;
    index = haystack.indexOf(needle, start);
  }
  if (start < text.length) parts.push(text.slice(start));
  return <>{parts}</>;
}

/** 顶部设置项搜索：可键盘导航的 combobox 弹层，命中项高亮并展示结果数。 */
export function SettingsSearchBox({
  inputRef,
  wrapRef,
  query,
  open,
  groups,
  activeId,
  onQueryChange,
  onFocus,
  onKeyDown,
  onClear,
  onPick,
}: SettingsSearchBoxProps) {
  const t = useT();
  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const visible = open && query.trim() !== '';
  const resultsId = 'settings-search-results';

  return (
    <div className="settings-topbar__search" ref={wrapRef}>
      <div className="settings-nav__search">
        <Icon name="search" size={14} />
        <input
          ref={inputRef}
          className="input"
          role="combobox"
          aria-expanded={visible}
          aria-controls={resultsId}
          aria-autocomplete="list"
          aria-activedescendant={
            visible && activeId ? `settings-search-option-${activeId}` : undefined
          }
          aria-keyshortcuts="Control+K Meta+K /"
          aria-label={t('settings.dialog.searchPlaceholder')}
          placeholder={t('settings.dialog.searchPlaceholder')}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
        />
        {query !== '' ? (
          <button
            type="button"
            className="settings-nav__search-clear"
            aria-label={t('settings.dialog.clearSearch')}
            data-testid="settings-search-clear"
            onClick={onClear}
          >
            <Icon name="x" size={12} />
          </button>
        ) : (
          <kbd className="settings-nav__kbd" aria-hidden="true" data-testid="settings-search-kbd">
            ⌘K
          </kbd>
        )}
      </div>
      {visible ? (
        <div className="settings-search-popover" data-testid="settings-search-popover">
          {total === 0 ? (
            <p className="settings-hint" role="status">
              {t('settings.dialog.noMatches')}
            </p>
          ) : (
            <>
              <p className="settings-search-popover__meta" role="status" aria-live="polite">
                {t('settings.dialog.searchCount', { count: total })}
              </p>
              <div
                className="settings-search-popover__list"
                id={resultsId}
                role="listbox"
                aria-label={t('settings.dialog.searchResultsAria')}
              >
                {groups.map((group) => (
                  <div
                    key={group.label}
                    className="settings-search-popover__group"
                    role="group"
                    aria-label={group.label}
                  >
                    <p className="settings-search-popover__group-title" aria-hidden="true">
                      {group.label}
                    </p>
                    {group.items.map((result) => {
                      const active = result.id === activeId;
                      return (
                        <div
                          key={result.id}
                          id={`settings-search-option-${result.id}`}
                          role="option"
                          aria-selected={active}
                          className={`settings-search-popover__item${active ? ' is-active' : ''}`}
                          data-testid={`settings-search-result-${result.id}`}
                          title={result.pathLabel}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => onPick(result)}
                        >
                          <HighlightedPath text={result.pathLabel} query={query} />
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
