import { useEffect, useRef, useState } from 'react';

type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'conflict' | 'error';

/** 自动保存比较的是整篇可变字段，不只正文：只改标题/状态/结论也要触发保存。 */
/** 小结写进列表操作后会自动落盘，因此摘要也参与脏检查；侧栏手动标签同理。 */
export function autosaveSignature(note: {
  title: string;
  body: string;
  status: string;
  verdict: string;
  summary?: string;
  tags?: string[];
}): string {
  return JSON.stringify([
    note.title,
    note.body,
    note.status,
    note.verdict,
    note.summary ?? '',
    note.tags ?? [],
  ]);
}

export interface AutosaveOptions {
  value: string;
  savedValue: string | null;
  save: () => Promise<boolean>;
  /** 保存返回 false 时区分「冲突」与普通写失败；未提供时按冲突处理。 */
  isConflict?: () => boolean;
  delayMs?: number;
}

export interface AutosaveState {
  status: AutosaveStatus;
  saveNow: () => Promise<boolean>;
}

export function useAutosave({
  value,
  savedValue,
  save,
  isConflict,
  delayMs = 1200,
}: AutosaveOptions): AutosaveState {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const latestSave = useRef(save);
  latestSave.current = save;
  const latestConflict = useRef(isConflict);
  latestConflict.current = isConflict;

  function failureStatus(): AutosaveStatus {
    return latestConflict.current && !latestConflict.current() ? 'error' : 'conflict';
  }

  useEffect(() => {
    if (savedValue === null || value === savedValue) {
      setStatus((current) => (current === 'saving' ? current : 'idle'));
      return;
    }
    setStatus('dirty');
    const timer = setTimeout(() => {
      setStatus('saving');
      void latestSave
        .current()
        .then((ok) => setStatus(ok ? 'idle' : failureStatus()))
        .catch(() => setStatus('error'));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, savedValue, delayMs]);

  async function saveNow(): Promise<boolean> {
    setStatus('saving');
    try {
      const ok = await save();
      setStatus(ok ? 'idle' : failureStatus());
      return ok;
    } catch {
      setStatus('error');
      return false;
    }
  }

  return { status, saveNow };
}
