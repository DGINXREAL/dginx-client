# Phase 7: GraphQL Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Note on numbering.** The spec's original Phase 7 ("Auth helpers") was absorbed into Phase 4. OAuth 2.0 is deferred to v1.5 per the spec. So this plan picks up what the spec called Phase 8 — the GraphQL editor — and renumbers it to Phase 7.

**Goal:** Open a GraphQL request and see a Query + Variables editor instead of a Body editor. Click Send and the request goes out as a `POST <url>` with `Content-Type: application/json` and a body of `{ "query": ..., "variables": ... }`. Variables in `{{var}}` form still resolve from the active environment in both the query and the variables JSON.

**Architecture:** No new modules — instead, two thin extensions:
1. `variableResolver` learns to resolve the `graphql.query` and `graphql.variables` strings.
2. `requestRunner` detects `type === 'graphql'` after variable resolution and transforms the request into a plain HTTP POST (with the GraphQL body) before passing it to `httpExecutor`.

The renderer adds one `GraphqlPanel` component and `RequestEditor` swaps it in when the active request is GraphQL. Method picker is forced to `POST` and disabled for GraphQL requests since GraphQL over HTTP is conventionally always POST.

**Tech Stack:** Same as Phase 6. New libraries: none.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

**Out of scope:**
- Schema introspection / autocomplete / syntax highlighting — bigger feature, would benefit from CodeMirror language packs.
- GET-style GraphQL (some servers accept queries as URL-encoded GET).
- File uploads via multipart GraphQL.
- Subscriptions / WebSockets.

---

## File Structure

**Created:**

```
src/
└── renderer/
    └── components/
        └── editor/
            └── GraphqlPanel.tsx                (NEW) Query + Variables textareas
```

**Modified:**

- `src/main/variableResolver.ts` — also resolve `req.graphql.query` and `req.graphql.variables` when present.
- `src/test/variableResolver.test.ts` — tests for the new resolution paths.
- `src/main/requestRunner.ts` — for GraphQL requests, build the JSON body and transform to HTTP POST before executing. Surface invalid-variables-JSON as a clear error.
- `src/test/requestRunner.test.ts` — tests for the GraphQL transform and the invalid-JSON error path.
- `src/shared/types.ts` — `RunErrorKind` gains `'invalid-variables-json'`.
- `src/renderer/components/RequestEditor.tsx` — swap "Body" section for "GraphQL" when type is graphql; disable method picker.

---

## Design Notes

**Variables are stored as a string, not parsed JSON.** The on-disk shape keeps `graphql.variables` as a string so the file is human-readable and the user's whitespace/comments-via-formatting survive. We parse only at send time. If the user has malformed JSON, we surface it the same way as `unresolved-variable` — a `RunResult` with a clear error kind, no network call.

**Variable resolution applies before JSON parsing.** This lets the user write `{ "userId": "{{userId}}" }` in the variables JSON. After substitution it becomes `{ "userId": "123" }` (or whatever the env says), then we `JSON.parse` it. If `userId` is `"alice"`, the resolved variables string is `{ "userId": "alice" }` — still valid. If the user wants a number, they'd write `{ "userId": {{userId}} }` (no quotes), which is correct.

**The transform happens in `requestRunner`, not in the executor.** The executor stays pure — it accepts a `Request` and runs it as HTTP. The runner is the integration point where business logic about request *kind* lives. Adding `graphqlExecutor` as a separate module would just be a thin call-through; folding it into the runner is simpler and matches what the spec calls a "thin glue layer".

**The original request file is preserved.** We persist the user's `{{var}}`-laden GraphQL request, not the resolved/transformed copy. Same pattern as Phase 6 — the resolved/transformed shape exists only for the network call.

**Empty variables.** If `graphql.variables` is an empty string or whitespace, we treat it as `{}` (no variables). The user shouldn't have to type `{}` to send a query that takes no variables.

---

### Task 1: variableResolver — resolve graphql fields

**Files:**
- Modify: `src/main/variableResolver.ts`
- Modify: `src/test/variableResolver.test.ts`

- [ ] **Step 1: Add tests for graphql resolution**

Read the existing test file. Inside the existing `describe('resolveRequest', ...)` block, add:

```ts
  it('resolves graphql query and variables', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      {
        id: 'g', name: 'G', type: 'graphql', method: 'POST',
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
        graphql: {
          query: 'query Hello { user(id: "{{uid}}") { name } }',
          variables: '{"id":"{{uid}}"}',
        },
      },
      { uid: '42' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.graphql?.query).toBe('query Hello { user(id: "42") { name } }');
    expect(r.resolved.graphql?.variables).toBe('{"id":"42"}');
  });

  it('reports missing variables that appear only in graphql fields', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      {
        id: 'g', name: 'G', type: 'graphql', method: 'POST',
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
        graphql: { query: '{{q}}', variables: '{}' },
      },
      {},
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.missing).toEqual(['q']);
  });
```

- [ ] **Step 2: Update `src/main/variableResolver.ts`**

Read the file. Find `resolveRequest`. After the existing resolution of `body`, add resolution for `graphql`:

```ts
const resolveGraphql = (
  graphql: Request['graphql'] | undefined,
  vars: Record<string, string>,
  acc: Acc,
): Request['graphql'] | undefined => {
  if (!graphql) return graphql;
  return {
    query: resolveOrCollect(graphql.query, vars, acc),
    variables: resolveOrCollect(graphql.variables, vars, acc),
  };
};
```

Update `resolveRequest` to call it, preserving the optional shape:

```ts
export const resolveRequest = (req: Request, vars: Record<string, string>): RequestResolution => {
  const acc: Acc = { missing: new Set() };
  const resolved: Request = {
    ...req,
    url: resolveOrCollect(req.url, vars, acc),
    params: resolveKeyValue(req.params, vars, acc),
    headers: resolveKeyValue(req.headers, vars, acc),
    auth: resolveAuth(req.auth, vars, acc),
    body: resolveBody(req.body, vars, acc),
    graphql: resolveGraphql(req.graphql, vars, acc),
  };
  if (acc.missing.size > 0) return { ok: false, missing: Array.from(acc.missing) };
  return { ok: true, resolved };
};
```

`Request['graphql']` is `{ query: string; variables: string } | undefined`. The helper handles `undefined` by returning it unchanged, so non-GraphQL requests are unaffected.

- [ ] **Step 3: Run tests**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- variableResolver && npx tsc --noEmit
```

Expected: 14 + 2 = 16 passed, 0 tsc errors.

- [ ] **Step 4: Commit**

```bash
git add src/main/variableResolver.ts src/test/variableResolver.test.ts
git commit -m "feat: variableResolver also resolves graphql.query and graphql.variables"
```

---

### Task 2: requestRunner — transform GraphQL to HTTP POST

**Files:**
- Modify: `src/shared/types.ts` — add `'invalid-variables-json'` to `RunErrorKind`.
- Modify: `src/main/requestRunner.ts`
- Modify: `src/test/requestRunner.test.ts`

- [ ] **Step 1: Update `src/shared/types.ts`**

Add `'invalid-variables-json'` to the `RunErrorKind` union:

```ts
export type RunErrorKind =
  | 'network' | 'timeout' | 'invalid-url' | 'tls' | 'aborted'
  | 'unresolved-variable' | 'invalid-variables-json' | 'unknown';
```

- [ ] **Step 2: Add tests to `src/test/requestRunner.test.ts`**

Read the existing file. Inside the `describe('requestRunner.run', ...)` block, add:

```ts
  it('GraphQL: transforms to POST + JSON body before executing', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '', headers: [], body: '',
      isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const req = {
      id: 'g', name: 'G', type: 'graphql' as const, method: 'GET' as const,
      url: 'https://e.com/graphql',
      params: [], headers: [],
      auth: { type: 'none' as const }, body: { type: 'none' as const },
      graphql: { query: 'query { x }', variables: '{"a":1}' },
    };
    await run('/p.req.json', req, null, null);
    expect(execute).toHaveBeenCalledTimes(1);
    const sent = execute.mock.calls[0][0] as Request;
    expect(sent.method).toBe('POST');
    expect(sent.body.type).toBe('json');
    if (sent.body.type !== 'json') throw new Error('expected json body');
    const parsed = JSON.parse(sent.body.content);
    expect(parsed.query).toBe('query { x }');
    expect(parsed.variables).toEqual({ a: 1 });
  });

  it('GraphQL: empty variables string sends {} as variables', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '', headers: [], body: '',
      isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    await run(
      '/p.req.json',
      {
        id: 'g', name: 'G', type: 'graphql' as const,
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' as const }, body: { type: 'none' as const },
        graphql: { query: 'query { x }', variables: '   ' },
      },
      null, null,
    );
    const sent = execute.mock.calls[0][0] as Request;
    if (sent.body.type !== 'json') throw new Error('expected json body');
    expect(JSON.parse(sent.body.content).variables).toEqual({});
  });

  it('GraphQL: invalid variables JSON returns error and does not call executor', async () => {
    const execute = vi.fn();
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const r = await run(
      '/p.req.json',
      {
        id: 'g', name: 'G', type: 'graphql' as const,
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' as const }, body: { type: 'none' as const },
        graphql: { query: 'query { x }', variables: 'not json' },
      },
      null, null,
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('invalid-variables-json');
    expect(execute).not.toHaveBeenCalled();
    const written = updateRequest.mock.calls[0][1] as Request;
    expect((written.lastResponse as RunResult).ok).toBe(false);
  });

  it('GraphQL: missing graphql block falls through harmlessly', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '', headers: [], body: '',
      isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));
    const { run } = await import('@/main/requestRunner');
    const r = await run(
      '/p.req.json',
      {
        id: 'g', name: 'G', type: 'graphql' as const,
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' as const }, body: { type: 'none' as const },
        // no `graphql` field
      },
      null, null,
    );
    expect(r.ok).toBe(true);
    const sent = execute.mock.calls[0][0] as Request;
    expect(sent.method).toBe('POST');
    if (sent.body.type !== 'json') throw new Error('expected json body');
    expect(JSON.parse(sent.body.content)).toEqual({ query: '', variables: {} });
  });
```

- [ ] **Step 3: Replace `src/main/requestRunner.ts`**

```ts
import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import { loadEnvVars } from '@/main/environmentStore';
import { resolveRequest } from '@/main/variableResolver';
import type { Request, RunResult } from '@/shared/types';

const buildGraphqlBody = (req: Request): { ok: true; json: string } | { ok: false; message: string } => {
  const query = req.graphql?.query ?? '';
  const rawVariables = req.graphql?.variables?.trim() ?? '';
  let variables: unknown = {};
  if (rawVariables !== '') {
    try {
      variables = JSON.parse(rawVariables);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `Invalid GraphQL variables JSON: ${m}` };
    }
  }
  return { ok: true, json: JSON.stringify({ query, variables }) };
};

const transformGraphqlToHttp = (req: Request, body: string): Request => ({
  ...req,
  method: 'POST',
  body: { type: 'json', content: body },
});

export const run = async (
  path: string,
  request: Request,
  projectPath: string | null,
  envName: string | null,
): Promise<RunResult> => {
  const vars = (projectPath && envName)
    ? await loadEnvVars(projectPath, envName)
    : {};
  const r = resolveRequest(request, vars);
  if (!r.ok) {
    const result: RunResult = {
      ok: false,
      kind: 'unresolved-variable',
      message: `Unresolved variable${r.missing.length > 1 ? 's' : ''}: ${r.missing.join(', ')}`,
    };
    await updateRequest(path, { ...request, lastResponse: result });
    return result;
  }

  let toExecute = r.resolved;
  if (toExecute.type === 'graphql') {
    const built = buildGraphqlBody(toExecute);
    if (!built.ok) {
      const result: RunResult = { ok: false, kind: 'invalid-variables-json', message: built.message };
      await updateRequest(path, { ...request, lastResponse: result });
      return result;
    }
    toExecute = transformGraphqlToHttp(toExecute, built.json);
  }

  const result = await execute(toExecute);
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
```

- [ ] **Step 4: Run tests**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestRunner && npx tsc --noEmit
```

Expected: previous 6 + 4 new = 10 runner tests, 0 tsc errors.

- [ ] **Step 5: Run full suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test 2>&1 | tail -5
```

Expected: 134+ tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/shared/types.ts src/main/requestRunner.ts src/test/requestRunner.test.ts
git commit -m "feat: requestRunner transforms GraphQL → HTTP POST; invalid-variables-json error kind"
```

---

### Task 3: GraphqlPanel component

**Files:** Create `src/renderer/components/editor/GraphqlPanel.tsx`

- [ ] **Step 1: Create the component**

```tsx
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
```

- [ ] **Step 2: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/editor/GraphqlPanel.tsx
git commit -m "feat: GraphqlPanel — Query and Variables textareas"
```

---

### Task 4: RequestEditor — show GraphQL section for graphql requests

**Files:**
- Modify: `src/renderer/components/RequestEditor.tsx`
- Modify: `src/renderer/components/editor/MethodPicker.tsx` (add disabled prop)

- [ ] **Step 1: Add a `disabled` prop to `MethodPicker.tsx`**

Read the file. Replace it with:

```tsx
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
```

- [ ] **Step 2: Add a `disabled` prop to `UrlBar.tsx`** (so RequestEditor can disable the method picker via UrlBar)

Read the file. Replace it with:

```tsx
import type { HttpMethod } from '@/shared/types';
import { MethodPicker } from './MethodPicker';

interface Props {
  method: HttpMethod;
  url: string;
  onMethodChange: (m: HttpMethod) => void;
  onUrlChange: (u: string) => void;
  methodDisabled?: boolean;
}

export function UrlBar({ method, url, onMethodChange, onUrlChange, methodDisabled = false }: Props) {
  return (
    <div className="flex gap-2">
      <MethodPicker value={method} onChange={onMethodChange} disabled={methodDisabled} />
      <input
        type="text"
        value={url}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="https://api.example.com/path"
        className="h-9 flex-1 rounded-md border border-border bg-background px-3 font-mono text-sm"
      />
    </div>
  );
}
```

- [ ] **Step 3: Replace `src/renderer/components/RequestEditor.tsx`**

```tsx
import { useState } from 'react';
import { Send } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Auth, Body, HttpMethod, KeyValue, Request } from '@/shared/types';
import { UrlBar } from './editor/UrlBar';
import { ParamsPanel } from './editor/ParamsPanel';
import { HeadersPanel } from './editor/HeadersPanel';
import { AuthPanel } from './editor/AuthPanel';
import { BodyPanel } from './editor/BodyPanel';
import { GraphqlPanel } from './editor/GraphqlPanel';
import { EnvSelector } from './EnvSelector';
import { cn } from '@/renderer/lib/cn';

type Section = 'params' | 'headers' | 'auth' | 'body';

export function RequestEditor() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const update = useTabsStore((s) => s.update);
  const send = useTabsStore((s) => s.send);
  const [section, setSection] = useState<Section>('params');

  const tab = activePath ? tabs.find((t) => t.path === activePath) ?? null : null;

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Click a request in the sidebar to open it.
      </div>
    );
  }

  const r = tab.draft;
  const isGraphql = r.type === 'graphql';
  const setPatch = (patch: Partial<Request>) => update(tab.path, patch);
  const handleSend = () => { void send(tab.path); };

  const sections: Array<{ key: Section; label: string }> = [
    { key: 'params', label: 'Params' },
    { key: 'headers', label: 'Headers' },
    { key: 'auth', label: 'Auth' },
    { key: 'body', label: isGraphql ? 'GraphQL' : 'Body' },
  ];

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex gap-2">
        <div className="flex-1">
          <UrlBar
            method={isGraphql ? 'POST' : (r.method ?? 'GET')}
            url={r.url}
            onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
            onUrlChange={(u) => setPatch({ url: u })}
            methodDisabled={isGraphql}
          />
        </div>
        <EnvSelector />
        <button
          type="button"
          onClick={handleSend}
          disabled={tab.sending || !r.url.trim()}
          className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {tab.sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      <div className="flex gap-1 border-b border-border">
        {sections.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            className={cn(
              'border-b-2 px-3 py-1.5 text-xs',
              section === s.key
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto">
        {section === 'params' && (
          <ParamsPanel value={r.params} onChange={(rows: KeyValue[]) => setPatch({ params: rows })} />
        )}
        {section === 'headers' && (
          <HeadersPanel value={r.headers} onChange={(rows: KeyValue[]) => setPatch({ headers: rows })} />
        )}
        {section === 'auth' && (
          <AuthPanel value={r.auth} onChange={(a: Auth) => setPatch({ auth: a })} />
        )}
        {section === 'body' && !isGraphql && (
          <BodyPanel value={r.body} onChange={(b: Body) => setPatch({ body: b })} />
        )}
        {section === 'body' && isGraphql && (
          <GraphqlPanel
            query={r.graphql?.query ?? ''}
            variables={r.graphql?.variables ?? ''}
            onQueryChange={(q) => setPatch({ graphql: { query: q, variables: r.graphql?.variables ?? '' } })}
            onVariablesChange={(v) => setPatch({ graphql: { query: r.graphql?.query ?? '', variables: v } })}
          />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5 && npm run lint 2>&1 | tail -5
```

Expected: 0 errors, all tests pass.

- [ ] **Step 5: Renderer build**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

- [ ] **Step 6: Commit**

```bash
git add src/renderer/components/editor/MethodPicker.tsx src/renderer/components/editor/UrlBar.tsx src/renderer/components/RequestEditor.tsx
git commit -m "feat: RequestEditor swaps Body for GraphqlPanel on graphql requests; method picker locked to POST"
```

---

### Task 5: Boot verification

**Files:** none.

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Manual checklist**

Use `https://countries.trevorblades.com/` — a public GraphQL endpoint that takes no auth.

1. **Create a GraphQL request**: hover a project → "+" → "New request" → choose **GraphQL** → name "Countries" → Create. The new request appears with a magenta `GQL` badge.
2. **Open it**. The method picker shows `POST` and is grayed out. The bottom section tabs show `Params · Headers · Auth · GraphQL`.
3. **URL**: `https://countries.trevorblades.com/`
4. **GraphQL** tab: paste this in Query:
   ```
   query Countries { countries { code name } }
   ```
   Leave Variables empty.
5. **Send.** Response shows JSON with a `countries` array. Status `200`.
6. **With variables**: replace query with:
   ```
   query Country($code: ID!) { country(code: $code) { name capital currency } }
   ```
   Variables: `{ "code": "US" }` — Send → response with US data.
7. **Variable substitution in GraphQL**: Create a "dev" env with `country=DE`. Activate it via EnvSelector. Set Variables to `{ "code": "{{country}}" }`. Send → response with Germany data.
8. **Bad variables JSON**: set Variables to `not json` → Send → red `invalid-variables-json` error in the response panel. No network call made.
9. **Bad query**: set Query to `query { nonExistentField }` → Send → `200` status (the GraphQL server returns errors in the JSON body; that's normal — GraphQL doesn't use HTTP error codes). The response body shows `{ "errors": [...] }` etc.
10. **Persistence**: send successfully, quit, relaunch, reopen → response is still shown.

If anything fails, capture the error.

- [ ] **Step 3: Commit any fixes.**

---

## Definition of Done for Phase 7

- New GraphQL requests open into a Query + Variables editor.
- Method picker locked to POST for GraphQL; URL bar otherwise unchanged.
- Variable substitution works in query, variables, URL, headers, auth, params (everywhere).
- Bad variables JSON surfaces as a clear error before any network call.
- All tests pass: previous (130) + variableResolver (2) + requestRunner (4) = 136+.
- `npx tsc --noEmit` and `npm run lint` both pass. Commits on `develop`.

## Out of Scope (next phases)

- **Phase 8: Polish.** File watcher (chokidar), error boundaries, keyboard shortcuts, response copy/save buttons, hover preview of resolved variables, body type expansions (form-urlencoded, form-data), schema introspection / autocomplete (CodeMirror language packs).
- **v1.5+:** OAuth 2.0, encrypted secrets, request history, scripting, import from other tools, sharing/sync.
