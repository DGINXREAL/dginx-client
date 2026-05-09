interface Props {
  query: string;
  variables: string;
  onQueryChange: (q: string) => void;
  onVariablesChange: (v: string) => void;
}

export function GraphqlPanel({ query, variables, onQueryChange, onVariablesChange }: Props) {
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-1 min-h-0 flex-col gap-1">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Query</span>
        <textarea
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          spellCheck={false}
          className="flex-1 resize-none rounded-md border border-border bg-background p-2 font-mono text-xs"
          placeholder="query Example { user(id: 1) { name email } }"
        />
      </div>
      <div className="flex h-40 flex-col gap-1">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Variables (JSON)
        </span>
        <textarea
          value={variables}
          onChange={(e) => onVariablesChange(e.target.value)}
          spellCheck={false}
          className="flex-1 resize-none rounded-md border border-border bg-background p-2 font-mono text-xs"
          placeholder='{ "id": 1 }'
        />
      </div>
    </div>
  );
}
