import { useEffect, useRef, useState } from 'react';

type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'conflict' | 'error';

/** 自动保存比较的是整篇可变字段，不只正文：只改标题/状态/结论也要触发保存。 */
export function autosaveSignature(note: {
  title: string;
  body: string;
  status: string;
  verdict: string;
}): string {
  return JSON.stringify([note.title, note.body, note.status, note.verdict]);
}

export interface AutosaveOptions {
  value: string;
  savedValue: string | null;
  save: () => Promise<boolean>;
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
  delayMs = 1200,
}: AutosaveOptions): AutosaveState {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const latestSave = useRef(save);
  latestSave.current = save;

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
        .then((ok) => setStatus(ok ? 'idle' : 'conflict'))
        .catch(() => setStatus('error'));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, savedValue, delayMs]);

  async function saveNow(): Promise<boolean> {
    setStatus('saving');
    try {
      const ok = await save();
      setStatus(ok ? 'idle' : 'conflict');
      return ok;
    } catch {
      setStatus('error');
      return false;
    }
  }

  return { status, saveNow };
}
