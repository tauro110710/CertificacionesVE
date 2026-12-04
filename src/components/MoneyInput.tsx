import React, { useEffect, useState } from 'react';
import { formatMoneyInput, parseMoneyInput } from '../utils/calculations';

type Props = {
  value: number | string;
  onChange: (value: number) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric';
  decimals?: number;
};

/** Editable free-text amount; keeps the user's keystrokes intact, then normalizes on blur. */
export default function MoneyInput({ value, onChange, className, disabled, required, placeholder, inputMode = 'decimal', decimals = 2 }: Props) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const [focused, setFocused] = useState(false);
  const [emptyDraft, setEmptyDraft] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(emptyDraft || value === '' ? '' : formatMoneyInput(value, decimals));
  }, [value, focused, emptyDraft]);

  return (
    <input
      type="text"
      inputMode={inputMode}
      value={draft}
      disabled={disabled}
      required={required}
      placeholder={placeholder}
      className={className}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        setDraft(e.target.value);
        setEmptyDraft(e.target.value.trim() === '');
        onChange(parseMoneyInput(e.target.value, decimals));
      }}
      onBlur={() => {
        const isEmpty = draft.trim() === '';
        setEmptyDraft(isEmpty);
        setFocused(false);
        const amount = parseMoneyInput(draft, decimals);
        onChange(amount);
        setDraft(isEmpty ? '' : formatMoneyInput(amount, decimals));
      }}
    />
  );
}
