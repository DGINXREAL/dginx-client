import type { HttpMethod } from '@/shared/types';

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const colorFor: Record<HttpMethod, string> = {
  GET: 'text-emerald-500',
  POST: 'text-amber-500',
  PUT: 'text-sky-500',
  PATCH: 'text-violet-500',
  DELETE: 'text-rose-500',
  HEAD: 'text-muted-foreground',
  OPTIONS: 'text-muted-foreground',
};

interface Props {
  value: HttpMethod;
  onChange: (m: HttpMethod) => void;
  disabled?: boolean;
}

export function MethodPicker({ value, onChange, disabled = false }: Props) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as HttpMethod)}
      disabled={disabled}
      className={`h-9 rounded-md border border-border bg-background px-2 font-mono text-xs font-semibold uppercase ${colorFor[value]} disabled:opacity-50`}
    >
      {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  );
}
