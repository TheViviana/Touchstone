import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/locale-context';

export interface SettingsNumberInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(value: number): void;
  ariaLabel: string;
  disabled?: boolean;
  testId?: string;
}

function format(value: number): string {
  return String(value);
}

/**
 * 数值输入框：输入期间保留字符串草稿，空值不立即回写默认值；
 * 合法值即时提交，越界时给出范围提示，失焦后钳制并回填。
 */
export function SettingsNumberInput({
  value,
  min,
  max,
  step,
  onChange,
  ariaLabel,
  disabled,
  testId,
}: SettingsNumberInputProps) {
  const t = useT();
  const [text, setText] = useState(() => format(value));
  const [invalid, setInvalid] = useState(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (focusedRef.current) return;
    setText(format(value));
    setInvalid(false);
  }, [value]);

  function handleChange(next: string): void {
    setText(next);
    if (next.trim() === '') {
      setInvalid(false);
      return;
    }
    const parsed = Number(next);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed !== value) onChange(parsed);
  }

  function handleBlur(): void {
    focusedRef.current = false;
    const parsed = Number(text);
    if (text.trim() === '' || !Number.isFinite(parsed)) {
      setText(format(value));
      setInvalid(false);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setText(format(clamped));
    setInvalid(false);
    if (clamped !== value) onChange(clamped);
  }

  return (
    <>
      <input
        className="input"
        type="number"
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-testid={testId}
        value={text}
        disabled={disabled}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={handleBlur}
      />
      {invalid ? (
        <small className="settings-field__error" role="alert">
          {t('settings.field.numberRange', { min, max })}
        </small>
      ) : null}
    </>
  );
}
