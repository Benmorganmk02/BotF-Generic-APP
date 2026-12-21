import * as React from 'react';
import { cn } from '@/lib/utils';

type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const inputClass =
  'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

/**
 * A number box that shows exactly what is typed while it has focus.
 * Many boxes turn an empty box into 0 (or their minimum) straight away, which made the box show "0"
 * after erasing it, so typing "15" gave "015". Here the typed text stays on screen while you type
 * (an erased box stays empty), and the box shows the saved number again once you click away.
 * A change made elsewhere while the box is focused (another player, a +/- button) still shows.
 */
const NumberInput = React.forwardRef<HTMLInputElement, InputProps>(({ value, onChange, onBlur, ...props }, ref) => {
  const [draft, setDraft] = React.useState<string | null>(null);
  const ownEdit = React.useRef(false);

  React.useEffect(() => {
    if (ownEdit.current) { ownEdit.current = false; return; }
    setDraft(null);
  }, [value]);

  return (
    <input
      {...props}
      ref={ref}
      type="number"
      value={draft ?? (typeof value === 'number' && !Number.isFinite(value) ? '' : value)}
      onChange={e => { ownEdit.current = true; setDraft(e.target.value); onChange?.(e); }}
      onBlur={e => { setDraft(null); ownEdit.current = false; onBlur?.(e); }}
    />
  );
});
NumberInput.displayName = 'NumberInput';

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => {
  // Controlled number boxes keep what is typed while focused (see NumberInput).
  if (type === 'number' && props.value !== undefined) {
    return <NumberInput className={cn(inputClass, className)} ref={ref} {...props} />;
  }
  return <input type={type} className={cn(inputClass, className)} ref={ref} {...props} />;
});
Input.displayName = 'Input';

export { Input };
