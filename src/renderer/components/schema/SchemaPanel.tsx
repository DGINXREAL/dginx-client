import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, X, AlertCircle } from 'lucide-react';
import type { IntrospectionQuery } from 'graphql';
import type { Request } from '@/shared/types';
import { api } from '@/renderer/lib/api';
import { SchemaTree } from './SchemaTree';

interface Props {
  request: Request;
  projectPath: string | null;
  envName: string | null;
  onClose: () => void;
}

interface State {
  loading: boolean;
  schema: IntrospectionQuery | null;
  error: string | null;
}

export function SchemaPanel({ request, projectPath, envName, onClose }: Props) {
  const [state, setState] = useState<State>({ loading: true, schema: null, error: null });

  const refresh = async () => {
    setState({ loading: true, schema: null, error: null });
    const r = await api.schema.introspect({
      url: request.url,
      headers: request.headers,
      auth: request.auth,
      verifySsl: request.verifySsl,
      projectPath,
      envName,
    });
    if (r.ok) setState({ loading: false, schema: r.introspection, error: null });
    else setState({ loading: false, schema: null, error: `${r.kind}: ${r.message}` });
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.url, projectPath, envName]);

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-border bg-background">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3 text-xs">
        <span className="font-semibold">Schema</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void refresh()}
            aria-label="Refresh schema"
            title="Refresh schema"
            disabled={state.loading}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            {state.loading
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
      <div className="flex-1 overflow-auto">
        {state.loading && (
          <div className="flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading schema…
          </div>
        )}
        {state.error && !state.loading && (
          <div className="flex items-start gap-2 p-3 text-xs">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            <div className="break-all font-mono text-rose-500">{state.error}</div>
          </div>
        )}
        {state.schema && !state.loading && !state.error && (
          <SchemaTree introspection={state.schema} />
        )}
      </div>
    </aside>
  );
}
