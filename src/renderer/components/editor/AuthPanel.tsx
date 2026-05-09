import type { Auth } from '@/shared/types';
import { VariableTooltip } from '@/renderer/components/ui/VariableTooltip';

interface Props {
  value: Auth;
  onChange: (a: Auth) => void;
  envVars?: Record<string, string>;
}

const TYPES: Array<{ key: Auth['type']; label: string }> = [
  { key: 'none', label: 'None' },
  { key: 'bearer', label: 'Bearer' },
  { key: 'basic', label: 'Basic' },
  { key: 'api-key', label: 'API key' },
];

const fieldClass = 'mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs';

export function AuthPanel({ value, onChange, envVars = {} }: Props) {
  const setType = (t: Auth['type']) => {
    if (t === value.type) return;
    switch (t) {
      case 'none':    onChange({ type: 'none' }); break;
      case 'bearer':  onChange({ type: 'bearer', token: '' }); break;
      case 'basic':   onChange({ type: 'basic', username: '', password: '' }); break;
      case 'api-key': onChange({ type: 'api-key', key: '', value: '', in: 'header' }); break;
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={`rounded-md border border-border px-3 py-1.5 text-xs ${value.type === t.key ? 'bg-accent' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {value.type === 'bearer' && (
        <label className="block text-xs text-muted-foreground">
          Token
          <VariableTooltip text={value.token} vars={envVars}>
            <input
              type="text"
              value={value.token}
              onChange={(e) => onChange({ type: 'bearer', token: e.target.value })}
              className={fieldClass}
            />
          </VariableTooltip>
        </label>
      )}
      {value.type === 'basic' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-muted-foreground">
            Username
            <VariableTooltip text={value.username} vars={envVars}>
              <input
                type="text"
                value={value.username}
                onChange={(e) => onChange({ type: 'basic', username: e.target.value, password: value.password })}
                className={fieldClass}
              />
            </VariableTooltip>
          </label>
          <label className="block text-xs text-muted-foreground">
            Password
            <VariableTooltip text={value.password} vars={envVars}>
              <input
                type="password"
                value={value.password}
                onChange={(e) => onChange({ type: 'basic', username: value.username, password: e.target.value })}
                className={fieldClass}
              />
            </VariableTooltip>
          </label>
        </div>
      )}
      {value.type === 'api-key' && (
        <div className="grid grid-cols-3 gap-2">
          <label className="block text-xs text-muted-foreground">
            Key
            <VariableTooltip text={value.key} vars={envVars}>
              <input
                type="text"
                value={value.key}
                onChange={(e) => onChange({ ...value, key: e.target.value })}
                className={fieldClass}
              />
            </VariableTooltip>
          </label>
          <label className="block text-xs text-muted-foreground">
            Value
            <VariableTooltip text={value.value} vars={envVars}>
              <input
                type="text"
                value={value.value}
                onChange={(e) => onChange({ ...value, value: e.target.value })}
                className={fieldClass}
              />
            </VariableTooltip>
          </label>
          <label className="block text-xs text-muted-foreground">
            In
            <select
              value={value.in}
              onChange={(e) => onChange({ ...value, in: e.target.value as 'header' | 'query' })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
            >
              <option value="header">Header</option>
              <option value="query">Query</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
