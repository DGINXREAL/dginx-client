import { useState } from 'react';
import { Wand2, WrapText } from 'lucide-react';
import type { Body } from '@/shared/types';
import { CodeEditor } from './CodeEditor';
import { jsonFormat } from './jsonFormat';
import { cn } from '@/renderer/lib/cn';

interface Props {
  value: Body;
  onChange: (b: Body) => void;
  envVars?: Record<string, string>;
}

const TYPES: Array<{ key: Body['type']; label: string }> = [
  { key: 'none', label: 'None' },
  { key: 'json', label: 'JSON' },
  { key: 'text', label: 'Text' },
];

export function BodyPanel({ value, onChange, envVars }: Props) {
  const [wrap, setWrap] = useState(true);
  const [formatError, setFormatError] = useState<string | null>(null);

  const setType = (t: Body['type']) => {
    if (t === value.type) return;
    if (t === 'none') onChange({ type: 'none' });
    else onChange({ type: t, content: value.type === 'none' ? '' : value.content });
  };

  const handleFormat = () => {
    if (value.type !== 'json') return;
    const r = jsonFormat(value.content);
    if (r.ok) {
      onChange({ type: 'json', content: r.value });
      setFormatError(null);
    } else {
      setFormatError('Invalid JSON');
      setTimeout(() => setFormatError(null), 1500);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={cn(
              'rounded-md border border-border px-3 py-1.5 text-xs',
              value.type === t.key && 'bg-accent',
            )}
          >
            {t.label}
          </button>
        ))}
        {value.type !== 'none' && (
          <div className="ml-auto flex items-center gap-1">
            {value.type === 'json' && (
              <button
                type="button"
                onClick={handleFormat}
                aria-label="Format JSON"
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Wand2 className="h-3 w-3" />
                <span>{formatError ?? 'Format'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setWrap((v) => !v)}
              aria-label="Toggle line wrap"
              title={wrap ? 'Wrap: on' : 'Wrap: off'}
              className={cn(
                'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs',
                wrap ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <WrapText className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
      {value.type !== 'none' && (
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={value.content}
            onChange={(v) => onChange({ type: value.type, content: v })}
            language={value.type === 'json' ? 'json' : 'text'}
            wrap={wrap}
            envVars={envVars}
            placeholder={value.type === 'json' ? '{ "key": "value" }' : 'Plain text body'}
          />
        </div>
      )}
      {value.type === 'none' && (
        <div className="text-xs text-muted-foreground">This request has no body.</div>
      )}
    </div>
  );
}
