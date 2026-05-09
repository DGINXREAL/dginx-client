import type { Body } from '@/shared/types';

interface Props {
  value: Body;
  onChange: (b: Body) => void;
}

const TYPES: Array<{ key: Body['type']; label: string }> = [
  { key: 'none', label: 'None' },
  { key: 'json', label: 'JSON' },
  { key: 'text', label: 'Text' },
];

export function BodyPanel({ value, onChange }: Props) {
  const setType = (t: Body['type']) => {
    if (t === value.type) return;
    if (t === 'none') onChange({ type: 'none' });
    else onChange({ type: t, content: value.type === 'none' ? '' : value.content });
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex gap-2">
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
      {value.type !== 'none' && (
        <textarea
          value={value.content}
          onChange={(e) => onChange({ type: value.type, content: e.target.value })}
          spellCheck={false}
          className="flex-1 resize-none rounded-md border border-border bg-background p-2 font-mono text-xs"
          placeholder={value.type === 'json' ? '{ "key": "value" }' : 'Plain text body'}
        />
      )}
      {value.type === 'none' && (
        <div className="text-xs text-muted-foreground">This request has no body.</div>
      )}
    </div>
  );
}
