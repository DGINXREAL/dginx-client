import { useState } from 'react';
import { Wand2, WrapText } from 'lucide-react';
import type { GraphQLSchema } from 'graphql';
import { CodeEditor } from './CodeEditor';
import { jsonFormat } from './jsonFormat';
import { graphqlFormat } from './graphqlFormat';
import { cn } from '@/renderer/lib/cn';

interface Props {
  query: string;
  variables: string;
  onQueryChange: (q: string) => void;
  onVariablesChange: (v: string) => void;
  envVars?: Record<string, string>;
  schema?: GraphQLSchema;
}

const formatButtonClass =
  'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground';

export function GraphqlPanel({ query, variables, onQueryChange, onVariablesChange, envVars, schema }: Props) {
  const [wrap, setWrap] = useState(true);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [variablesError, setVariablesError] = useState<string | null>(null);

  const handleFormatQuery = () => {
    const r = graphqlFormat(query);
    if (r.ok) {
      onQueryChange(r.value);
      setQueryError(null);
    } else {
      setQueryError('Invalid GraphQL');
      setTimeout(() => setQueryError(null), 1500);
    }
  };

  const handleFormatVariables = () => {
    const r = jsonFormat(variables);
    if (r.ok) {
      onVariablesChange(r.value);
      setVariablesError(null);
    } else {
      setVariablesError('Invalid JSON');
      setTimeout(() => setVariablesError(null), 1500);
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
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Query</span>
          <button
            type="button"
            onClick={handleFormatQuery}
            aria-label="Format GraphQL"
            className={formatButtonClass}
          >
            <Wand2 className="h-3 w-3" />
            <span>{queryError ?? 'Format'}</span>
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={query}
            onChange={onQueryChange}
            language="graphql"
            wrap={wrap}
            envVars={envVars}
            schema={schema}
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
            onClick={handleFormatVariables}
            aria-label="Format JSON"
            className={formatButtonClass}
          >
            <Wand2 className="h-3 w-3" />
            <span>{variablesError ?? 'Format'}</span>
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={variables}
            onChange={onVariablesChange}
            language="json"
            wrap={wrap}
            envVars={envVars}
            query={query}
            schema={schema}
            placeholder='{ "id": 1 }'
          />
        </div>
      </div>
    </div>
  );
}
