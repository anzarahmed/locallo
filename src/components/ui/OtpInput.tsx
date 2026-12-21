import { useEffect, useRef, type ClipboardEvent, type JSX, type KeyboardEvent } from 'react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}

export default function OtpInput({
  value,
  onChange,
  length = 6,
  invalid = false,
  disabled = false,
  autoFocus = false,
  ariaLabel = 'Verification code',
}: Props): JSX.Element {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, index) => value[index] ?? '');

  useEffect(() => {
    if (autoFocus) inputRefs.current[0]?.focus();
  }, [autoFocus]);

  function updateDigits(next: string[]): void {
    onChange(next.join(''));
  }

  function focusAt(index: number): void {
    inputRefs.current[Math.max(0, Math.min(length - 1, index))]?.focus();
  }

  function handleChange(index: number, raw: string): void {
    const entered = raw.replace(/\D/g, '');
    if (!entered) {
      const next = [...digits];
      next[index] = '';
      updateDigits(next);
      return;
    }

    const next = [...digits];
    entered.slice(0, length - index).split('').forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    updateDigits(next);
    focusAt(index + entered.length);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      focusAt(index - 1);
    } else if (event.key === 'ArrowLeft') {
      focusAt(index - 1);
    } else if (event.key === 'ArrowRight') {
      focusAt(index + 1);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>): void {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    const next = Array.from({ length }, (_, index) => pasted[index] ?? '');
    updateDigits(next);
    focusAt(pasted.length);
  }

  return (
    <div className="flex justify-center gap-2.5">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => { inputRefs.current[index] = element; }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`${ariaLabel} digit ${index + 1}`}
          onChange={(event) => handleChange(index, event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          className={`w-11 h-12 text-center text-lg font-semibold border-2 rounded-xl focus:outline-none focus:ring-2 transition-colors disabled:opacity-60 ${
            invalid
              ? 'border-red-400 focus:ring-red-400 bg-red-50'
              : 'border-gray-300 focus:ring-indigo-500 focus:border-indigo-500'
          }`}
        />
      ))}
    </div>
  );
}
