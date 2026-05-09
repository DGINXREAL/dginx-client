import { useState } from 'react';
import { Wand2, WrapText } from 'lucide-react';
import { CodeEditor } from './CodeEditor';
import { jsonFormat } from './jsonFormat';
import { cn } from '@/renderer/lib/cn';

interface Props {
  query: string;
  variables: string;
  onQueryChange: (q: string) => void;
  onVariablesChange: (v: string) => void;
}

export function GraphqlPanel({ query, variables, onQueryChange, onVariablesChange }: Props) {
  const [wrap, setWrap] = useState(true);
  const [formatError, setFormatError] = useState<string | null>(null);

  const handleFormat = () => {
    const r = jsonFormat(variables);
    if (r.ok) {
      onVariablesChange(r.value);
      setFormatError(null);
    } else {
      setFormatError('Invalid JSON');
      setTimeout(() => setFormatError(null), 1500);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-end gap-1">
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

      <div className="flex flex-1 min-h-0 flex-col gap-1">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Query</span>
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={query}
            onChange={onQueryChange}
            language="graphql"
            wrap={wrap}
            placeholder="query Example { user(id: 1) { name email } }"
          />
        </div>
      </div>

      <div className="flex h-40 flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Variables (JSON)
          </span>
          <button
            type="button"
            onClick={handleFormat}
            aria-label="Format JSON"
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Wand2 className="h-3 w-3" />
            <span>{formatError ?? 'Format'}</span>
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={variables}
            onChange={onVariablesChange}
            language="json"
            wrap={wrap}
            placeholder='{ "id": 1 }'
          />
        </div>
      </div>
    </div>
  );
}
