import { useMemo, useState, type ReactNode } from 'react';
import { extractVariables } from '@/renderer/lib/extractVariables';
import { cn } from '@/renderer/lib/cn';

interface Props {
  /** The text to scan for {{var}} references. */
  text: string;
  /** Resolved env variables for the active project's active env. */
  vars: Record<string, string>;
  children: ReactNode;
  className?: string;
}

/**
 * Wraps any element. When the wrapped element is hovered (or focused),
 * if `text` contains any `{{var}}` references the tooltip lists each
 * variable and its resolved value. If a referenced variable isn't in
 * `vars`, it's labelled "unresolved" in red.
 */
export function VariableTooltip({ text, vars, children, className }: Props) {
  const [open, setOpen] = useState(false);
  const variables = useMemo(() => extractVariables(text), [text]);
  const hasVars = variables.length > 0;

  return (
    <div
      className={cn('relative', className)}
      onMouseEnter={() => hasVars && setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => hasVars && setOpen(true)}
      onBlurCapture={() => setOpen(false)}
    >
      {children}
      {open && hasVars && (
        <div className="pointer-events-none absolute bottom-full left-0 z-30 mb-1 max-w-md rounded-md border border-border bg-background p-2 shadow-md">
          {variables.map((name) => (
            <div key={name} className="flex items-baseline gap-2 font-mono text-xs">
              <span className="shrink-0 text-muted-foreground">{`{{${name}}}`}</span>
              {vars[name] !== undefined ? (
                <span className="break-all">{vars[name]}</span>
              ) : (
                <span className="italic text-rose-500">unresolved</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
