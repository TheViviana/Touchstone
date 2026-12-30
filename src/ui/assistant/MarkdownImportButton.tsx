import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useT } from '../i18n/locale-context';
import { readTextFile } from './read-md';

export interface MarkdownImportButtonProps {
  label: string;
  onImport: (filename: string, text: string) => void;
  testId?: string;
  disabled?: boolean;
}

/** 隐藏的 .md 文件选择器按钮：读取失败或文件为空时就地提示。 */
export function MarkdownImportButton({
  label,
  onImport,
  testId,
  disabled,
}: MarkdownImportButtonProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void readTextFile(file)
      .then((text) => {
        if (!text.trim()) {
          setError(t('chat.markdownImport.empty'));
          return;
        }
        setError('');
        onImport(file.name, text);
      })
      .catch(() => setError(t('chat.markdownImport.readFailed')));
  }

  return (
    <span className="md-import">
      <button
        type="button"
        className="md-import__button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {label}
      </button>
      <input
        ref={inputRef}
        className="md-import-input"
        type="file"
        accept=".md,.markdown,text/markdown"
        data-testid={testId}
        onChange={handleChange}
      />
      {error ? (
        <span className="inline-error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
