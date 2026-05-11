import { useState } from 'react';
import { Loader2, RefreshCw, X, AlertCircle } from 'lucide-react';
import type { IntrospectionQuery } from 'graphql';
import { SchemaTree } from './SchemaTree';
import { SchemaSearchInput } from './SchemaSearchInput';

interface Props {
  status: 'idle' | 'loading' | 'ready' | 'error';
  introspection?: IntrospectionQuery;
  error?: string;
  onRefresh: () => void;
  onClose: () => void;
}

export function SchemaPanel({ status, introspection, error, onRefresh, onClose }: Props) {
  const [query, setQuery] = useState('');

  return (
    <aside className="flex h-full w-full flex-col bg-background">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3 text-xs">
        <span className="font-semibold">Schema</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh schema"
            title="Refresh schema"
            disabled={status === 'loading'}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            {status === 'loading'
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schema panel"
            title="Close"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>
      {status === 'ready' && introspection && (
        <SchemaSearchInput value={query} onChange={setQuery} />
      )}
      <div className="flex-1 overflow-auto">
        {status === 'loading' && (
          <div className="flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading schema…
          </div>
        )}
        {status === 'error' && error && (
          <div className="flex items-start gap-2 p-3 text-xs">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            <div className="break-all font-mono text-rose-500">{error}</div>
          </div>
        )}
        {status === 'idle' && (
          <div className="p-3 text-xs text-muted-foreground">Enter a URL to load the schema.</div>
        )}
        {status === 'ready' && introspection && (
          <SchemaTree introspection={introspection} query={query} />
        )}
      </div>
    </aside>
  );
}
