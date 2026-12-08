import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface FormattedAmountInputProps {
  /** Current amount in FCFA (integer). */
  value: number;
  onChange: (amount: number) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Forwarded to the underlying input (e.g. aria-invalid, aria-describedby). */
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
  className?: string;
}

const formatAmount = (n: number) =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n || 0);

const parseAmount = (text: string) => {
  const digits = text.replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

/**
 * Money input that displays thousand separators while typing
 * (e.g. "35 000") and reports the plain numeric amount to the parent.
 * Keeps local text state so backspace over a separator still works.
 */
export function FormattedAmountInput({
  value,
  onChange,
  id,
  name,
  placeholder,
  disabled,
  className,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: FormattedAmountInputProps) {
  const [text, setText] = useState(() => (value ? formatAmount(value) : ''));
  const lastEmitted = useRef(value);

  // Sync when the parent changes the amount externally (edit dialog, reset).
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setText(value ? formatAmount(value) : '');
    }
  }, [value]);

  const handleChange = (raw: string) => {
    const amount = parseAmount(raw);
    lastEmitted.current = amount;
    setText(raw === '' ? '' : formatAmount(amount));
    onChange(amount);
  };

  return (
    <Input
      id={id}
      name={name}
      type="text"
      inputMode="numeric"
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      className={cn(className)}
      onChange={(e) => handleChange(e.target.value)}
    />
  );
}
