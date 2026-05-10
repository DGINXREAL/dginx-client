# GraphQL Autocomplete Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add schema-driven autocomplete to the GraphQL query editor and variable-name + type-aware value autocomplete to the variables JSON editor.

**Architecture:** A new Zustand `schemaStore` becomes the single source of truth for introspected schemas, keyed by `(projectPath, envName, resolvedUrl)`. A `useGraphqlSchema` hook drives auto-fetching from `RequestEditor` and feeds both `SchemaPanel` (now a pure presentation component) and the `CodeEditor` (which gets new optional `schema` and `query` props). Two CodeMirror extensions are wired in: `cm6-graphql`'s built-in `graphql(schema)` for the query editor, and a new custom `CompletionSource` for the variables editor.

**Tech Stack:** React 19, Zustand, TypeScript, Vitest, CodeMirror 6 via `@uiw/react-codemirror`, `cm6-graphql`, `graphql` (`parse`, `buildClientSchema`), `@codemirror/autocomplete`.

**Spec:** `docs/superpowers/specs/2026-05-10-graphql-autocomplete-design.md`

**File map:**
- `src/renderer/state/schemaStore.ts` *(new)* — Zustand store; cache, fetch, refresh.
- `src/test/schemaStore.test.ts` *(new)* — unit tests for the store.
- `src/renderer/lib/useGraphqlSchema.ts` *(new)* — hook driving fetches and exposing entry to consumers.
- `src/renderer/components/editor/variablesCompletion.ts` *(new)* — pure CompletionSource factory + helpers.
- `src/test/variablesCompletion.test.ts` *(new)* — unit tests for extraction, scanner, completions.
- `src/renderer/components/RequestEditor.tsx` *(modified)* — calls hook, threads props.
- `src/renderer/components/editor/GraphqlPanel.tsx` *(modified)* — accepts `schema`, threads to children.
- `src/renderer/components/editor/CodeEditor.tsx` *(modified)* — accepts `schema` + `query`; wires extensions; flips `autocompletion: true`.
- `src/renderer/components/schema/SchemaPanel.tsx` *(modified)* — drops local state; pure presentation.

---

## Task 1: Schema store — module skeleton + cache key + first test

**Files:**
- Create: `src/renderer/state/schemaStore.ts`
- Create: `src/test/schemaStore.test.ts`

This task creates the store with a minimal `getEntry` API and a `makeCacheKey` helper. No fetch yet — just the data structure and selector ergonomics.

- [ ] **Step 1: Write the failing test**

Write to `src/test/schemaStore.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';

describe('schemaStore', () => {
  beforeEach(async () => {
    const mod = await import('@/renderer/state/schemaStore');
    mod.useSchemaStore.setState({ entries: new Map(), order: [], inFlight: new Map() });
  });

  it('makeCacheKey joins project, env, url with pipes', async () => {
    const { makeCacheKey } = await import('@/renderer/state/schemaStore');
    expect(makeCacheKey('/p', 'dev', 'https://api/graphql'))
      .toBe('/p|dev|https://api/graphql');
  });

  it('makeCacheKey treats null project/env as empty strings', async () => {
    const { makeCacheKey } = await import('@/renderer/state/schemaStore');
    expect(makeCacheKey(null, null, 'https://api/graphql'))
      .toBe('||https://api/graphql');
  });

  it('getEntry returns undefined for unknown key', async () => {
    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    expect(useSchemaStore.getState().getEntry('nope')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Write minimal implementation**

Write to `src/renderer/state/schemaStore.ts`:

```ts
import { create } from 'zustand';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';

export type SchemaEntry =
  | { status: 'loading' }
  | { status: 'ready'; introspection: IntrospectionQuery; schema: GraphQLSchema }
  | { status: 'error'; error: string };

export type CacheKey = string;

export const makeCacheKey = (
  projectPath: string | null,
  envName: string | null,
  resolvedUrl: string,
): CacheKey => `${projectPath ?? ''}|${envName ?? ''}|${resolvedUrl}`;

interface State {
  entries: Map<CacheKey, SchemaEntry>;
  order: CacheKey[];
  inFlight: Map<CacheKey, Promise<void>>;
  getEntry: (key: CacheKey) => SchemaEntry | undefined;
}

export const useSchemaStore = create<State>((set, get) => ({
  entries: new Map(),
  order: [],
  inFlight: new Map(),
  getEntry: (key) => get().entries.get(key),
}));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/schemaStore.ts src/test/schemaStore.test.ts
git commit -m "feat(schema): add schemaStore skeleton with cache key helper"
```

---

## Task 2: Schema store — `fetchIfMissing` with introspection mock

**Files:**
- Modify: `src/renderer/state/schemaStore.ts`
- Modify: `src/test/schemaStore.test.ts`

Adds the fetch action. This is where `buildClientSchema` is called and entries transition through `loading → ready | error`. We mock `api.schema.introspect` and `buildClientSchema` in tests.

- [ ] **Step 1: Write the failing tests**

Append to `src/test/schemaStore.test.ts` (inside the existing `describe`):

```ts
  it('fetchIfMissing transitions loading → ready and stores introspection + schema', async () => {
    const fakeIntrospection = { __schema: {} } as never;
    const fakeSchema = { fake: true } as never;
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: fakeIntrospection });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => fakeSchema) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await useSchemaStore.getState().fetchIfMissing('k1', input);
    const entry = useSchemaStore.getState().getEntry('k1');
    expect(entry).toEqual({ status: 'ready', introspection: fakeIntrospection, schema: fakeSchema });
    expect(introspect).toHaveBeenCalledTimes(1);
  });

  it('fetchIfMissing stores an error entry when introspect fails', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: false, kind: 'network', message: 'boom' });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    await useSchemaStore.getState().fetchIfMissing('k2', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(useSchemaStore.getState().getEntry('k2')).toEqual({ status: 'error', error: 'network: boom' });
  });

  it('fetchIfMissing stores an error entry when buildClientSchema throws', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => { throw new Error('bad shape'); }) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    await useSchemaStore.getState().fetchIfMissing('k3', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(useSchemaStore.getState().getEntry('k3')).toEqual({ status: 'error', error: 'bad shape' });
  });

  it('fetchIfMissing dedupes concurrent calls for the same key', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await Promise.all([
      useSchemaStore.getState().fetchIfMissing('k4', input),
      useSchemaStore.getState().fetchIfMissing('k4', input),
      useSchemaStore.getState().fetchIfMissing('k4', input),
    ]);
    expect(introspect).toHaveBeenCalledTimes(1);
  });

  it('fetchIfMissing is a no-op when entry already ready', async () => {
    const introspect = vi.fn();
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    useSchemaStore.setState((s) => {
      s.entries.set('k5', { status: 'ready', introspection: {} as never, schema: {} as never });
      return { entries: s.entries };
    });
    await useSchemaStore.getState().fetchIfMissing('k5', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(introspect).not.toHaveBeenCalled();
  });
```

Add `import { vi } from 'vitest';` to the imports at the top of the test file (replace existing `vitest` import line):

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
```

Add a `beforeEach` reset for module mocks at the top of the existing `beforeEach` block:

```ts
  beforeEach(async () => {
    vi.resetModules();
    vi.doUnmock('@/renderer/lib/api');
    vi.doUnmock('graphql');
    const mod = await import('@/renderer/state/schemaStore');
    mod.useSchemaStore.setState({ entries: new Map(), order: [], inFlight: new Map() });
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: FAIL — `fetchIfMissing` is not defined on the store.

- [ ] **Step 3: Implement `fetchIfMissing`**

Replace `src/renderer/state/schemaStore.ts` with:

```ts
import { create } from 'zustand';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';
import { buildClientSchema } from 'graphql';
import { api } from '@/renderer/lib/api';
import type { IntrospectInput } from '@/shared/api';

export type SchemaEntry =
  | { status: 'loading' }
  | { status: 'ready'; introspection: IntrospectionQuery; schema: GraphQLSchema }
  | { status: 'error'; error: string };

export type CacheKey = string;

export const makeCacheKey = (
  projectPath: string | null,
  envName: string | null,
  resolvedUrl: string,
): CacheKey => `${projectPath ?? ''}|${envName ?? ''}|${resolvedUrl}`;

interface State {
  entries: Map<CacheKey, SchemaEntry>;
  order: CacheKey[];
  inFlight: Map<CacheKey, Promise<void>>;
  getEntry: (key: CacheKey) => SchemaEntry | undefined;
  fetchIfMissing: (key: CacheKey, input: IntrospectInput) => Promise<void>;
}

const setEntry = (
  state: State,
  key: CacheKey,
  entry: SchemaEntry,
): Pick<State, 'entries' | 'order'> => {
  const entries = new Map(state.entries);
  entries.set(key, entry);
  const order = state.order.filter((k) => k !== key);
  order.push(key);
  return { entries, order };
};

const runFetch = async (
  set: (partial: Partial<State> | ((s: State) => Partial<State>)) => void,
  get: () => State,
  key: CacheKey,
  input: IntrospectInput,
): Promise<void> => {
  set((s) => setEntry(s, key, { status: 'loading' }));
  const result = await api.schema.introspect(input);
  if (!result.ok) {
    set((s) => setEntry(s, key, { status: 'error', error: `${result.kind}: ${result.message}` }));
    return;
  }
  try {
    const schema = buildClientSchema(result.introspection);
    set((s) => setEntry(s, key, { status: 'ready', introspection: result.introspection, schema }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    set((s) => setEntry(s, key, { status: 'error', error: message }));
  } finally {
    const inFlight = new Map(get().inFlight);
    inFlight.delete(key);
    set({ inFlight });
  }
};

export const useSchemaStore = create<State>((set, get) => ({
  entries: new Map(),
  order: [],
  inFlight: new Map(),
  getEntry: (key) => get().entries.get(key),
  fetchIfMissing: async (key, input) => {
    const existing = get().entries.get(key);
    if (existing && existing.status === 'ready') return;
    if (existing && existing.status === 'loading') {
      const p = get().inFlight.get(key);
      if (p) return p;
    }
    const inFlightExisting = get().inFlight.get(key);
    if (inFlightExisting) return inFlightExisting;
    const promise = runFetch(set, get, key, input);
    const inFlight = new Map(get().inFlight);
    inFlight.set(key, promise);
    set({ inFlight });
    return promise;
  },
}));
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: PASS (8 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/schemaStore.ts src/test/schemaStore.test.ts
git commit -m "feat(schema): add fetchIfMissing with dedupe and buildClientSchema"
```

---

## Task 3: Schema store — `refresh` + LRU eviction

**Files:**
- Modify: `src/renderer/state/schemaStore.ts`
- Modify: `src/test/schemaStore.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/test/schemaStore.test.ts`:

```ts
  it('refresh refetches even when cached ready', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await useSchemaStore.getState().fetchIfMissing('k', input);
    await useSchemaStore.getState().refresh('k', input);
    expect(introspect).toHaveBeenCalledTimes(2);
  });

  it('LRU evicts oldest entry when over cap (16)', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    for (let i = 0; i < 17; i++) await useSchemaStore.getState().fetchIfMissing(`k${i}`, input);
    expect(useSchemaStore.getState().getEntry('k0')).toBeUndefined();
    expect(useSchemaStore.getState().getEntry('k16')).toBeDefined();
    expect(useSchemaStore.getState().entries.size).toBe(16);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: FAIL — `refresh` not defined; LRU not enforced (entries.size === 17).

- [ ] **Step 3: Implement `refresh` + LRU**

In `src/renderer/state/schemaStore.ts`:

Add the cap constant near the top:

```ts
const CACHE_CAP = 16;
```

Modify `setEntry` to enforce the cap:

```ts
const setEntry = (
  state: State,
  key: CacheKey,
  entry: SchemaEntry,
): Pick<State, 'entries' | 'order'> => {
  const entries = new Map(state.entries);
  entries.set(key, entry);
  const order = state.order.filter((k) => k !== key);
  order.push(key);
  while (order.length > CACHE_CAP) {
    const dropped = order.shift();
    if (dropped !== undefined) entries.delete(dropped);
  }
  return { entries, order };
};
```

Add `refresh` to the `State` interface:

```ts
  refresh: (key: CacheKey, input: IntrospectInput) => Promise<void>;
```

Add the implementation in the `create` body (next to `fetchIfMissing`):

```ts
  refresh: async (key, input) => {
    const existing = get().inFlight.get(key);
    if (existing) await existing;
    const promise = runFetch(set, get, key, input);
    const inFlight = new Map(get().inFlight);
    inFlight.set(key, promise);
    set({ inFlight });
    return promise;
  },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/test/schemaStore.test.ts`
Expected: PASS (10 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/schemaStore.ts src/test/schemaStore.test.ts
git commit -m "feat(schema): add refresh and LRU eviction to schemaStore"
```

---

## Task 4: `useGraphqlSchema` hook

**Files:**
- Create: `src/renderer/lib/useGraphqlSchema.ts`

No unit test for the hook itself — it's a thin adapter. Its behavior is exercised by component tests in later tasks. The store and its primitives are already covered.

- [ ] **Step 1: Write the hook**

Write to `src/renderer/lib/useGraphqlSchema.ts`:

```ts
import { useEffect, useMemo } from 'react';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';
import type { Request } from '@/shared/types';
import type { IntrospectInput } from '@/shared/api';
import { makeCacheKey, useSchemaStore } from '@/renderer/state/schemaStore';

interface Args {
  request: Request;
  projectPath: string | null;
  envName: string | null;
  envVars: Record<string, string>;
  enabled: boolean;
}

interface Result {
  status: 'idle' | 'loading' | 'ready' | 'error';
  schema?: GraphQLSchema;
  introspection?: IntrospectionQuery;
  error?: string;
  refresh: () => void;
}

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

const resolvePlaceholders = (
  text: string,
  vars: Record<string, string>,
): { ok: true; value: string } | { ok: false } => {
  let missing = false;
  const out = text.replace(PLACEHOLDER, (_m, name: string) => {
    const v = vars[name];
    if (v === undefined) { missing = true; return ''; }
    return v;
  });
  return missing ? { ok: false } : { ok: true, value: out };
};

export function useGraphqlSchema(args: Args): Result {
  const { request, projectPath, envName, envVars, enabled } = args;

  const resolved = useMemo(() => resolvePlaceholders(request.url, envVars), [request.url, envVars]);
  const cacheKey = useMemo(
    () => (resolved.ok ? makeCacheKey(projectPath, envName, resolved.value) : null),
    [resolved, projectPath, envName],
  );

  const entry = useSchemaStore((s) => (cacheKey ? s.entries.get(cacheKey) : undefined));
  const fetchIfMissing = useSchemaStore((s) => s.fetchIfMissing);
  const refresh = useSchemaStore((s) => s.refresh);

  const input: IntrospectInput | null = useMemo(() => {
    if (!enabled || !cacheKey) return null;
    return {
      url: request.url,
      headers: request.headers,
      auth: request.auth,
      verifySsl: request.verifySsl,
      projectPath,
      envName,
    };
  }, [enabled, cacheKey, request.url, request.headers, request.auth, request.verifySsl, projectPath, envName]);

  useEffect(() => {
    if (cacheKey && input) void fetchIfMissing(cacheKey, input);
  }, [cacheKey, input, fetchIfMissing]);

  if (!enabled || !cacheKey) return { status: 'idle', refresh: () => {} };
  if (!entry) return { status: 'loading', refresh: () => { if (input) void refresh(cacheKey, input); } };
  switch (entry.status) {
    case 'loading':
      return { status: 'loading', refresh: () => { if (input) void refresh(cacheKey, input); } };
    case 'error':
      return { status: 'error', error: entry.error, refresh: () => { if (input) void refresh(cacheKey, input); } };
    case 'ready':
      return {
        status: 'ready',
        schema: entry.schema,
        introspection: entry.introspection,
        refresh: () => { if (input) void refresh(cacheKey, input); },
      };
  }
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/lib/useGraphqlSchema.ts
git commit -m "feat(schema): add useGraphqlSchema hook"
```

---

## Task 5: Wire `useGraphqlSchema` into `RequestEditor` and `SchemaPanel`

**Files:**
- Modify: `src/renderer/components/RequestEditor.tsx`
- Modify: `src/renderer/components/schema/SchemaPanel.tsx`

This task makes the panel render from the hook's data instead of fetching itself. Autocomplete in the editor is added in later tasks; this just establishes the shared source of truth.

- [ ] **Step 1: Refactor `SchemaPanel` to be presentational**

Replace `src/renderer/components/schema/SchemaPanel.tsx` entirely with:

```tsx
import { Loader2, RefreshCw, X, AlertCircle } from 'lucide-react';
import type { IntrospectionQuery } from 'graphql';
import { SchemaTree } from './SchemaTree';

interface Props {
  status: 'idle' | 'loading' | 'ready' | 'error';
  introspection?: IntrospectionQuery;
  error?: string;
  onRefresh: () => void;
  onClose: () => void;
}

export function SchemaPanel({ status, introspection, error, onRefresh, onClose }: Props) {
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
          <SchemaTree introspection={introspection} />
        )}
      </div>
    </aside>
  );
}
```

- [ ] **Step 2: Wire the hook in `RequestEditor`**

In `src/renderer/components/RequestEditor.tsx`, add to the imports near the top:

```tsx
import { useGraphqlSchema } from '@/renderer/lib/useGraphqlSchema';
```

Right after the existing `const envVars = useActiveEnvVars();` line, add:

```tsx
const schemaState = useGraphqlSchema({
  request: tab?.draft ?? { id: '', name: '', type: 'http', url: '', params: [], headers: [], auth: { type: 'none' }, body: { type: 'none' } } as Request,
  projectPath: null,
  envName: null,
  envVars,
  enabled: false,
});
```

We'll re-bind `schemaState` correctly below where `tab`, `project`, and `envName` are available — but the hook must be called unconditionally at the top level of the component. To resolve this, move the hook below the early-return guard but rewrite the early-return: instead of an early `return`, fall through to a render branch.

Replace the early-return block:

```tsx
  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Click a request in the sidebar to open it.
      </div>
    );
  }
```

with:

```tsx
  // Hook must run unconditionally; placeholder request when no tab
  const r: Request = tab?.draft ?? {
    id: '', name: '', type: 'http', url: '',
    params: [], headers: [], auth: { type: 'none' }, body: { type: 'none' },
  };
```

(Delete the prior `const r = tab.draft;` line further down so we don't redeclare.)

Then move the `project` / `envName` derivation up so they're available when the hook is called:

```tsx
  const project = tab && activePath
    ? workspace?.projects.find((p) => activePath.startsWith(p.path + '/')) ?? null
    : null;
  const envName = project?.activeEnvironment ?? null;
  const isGraphql = r.type === 'graphql';

  const schemaState = useGraphqlSchema({
    request: r,
    projectPath: project?.path ?? null,
    envName,
    envVars,
    enabled: !!tab && isGraphql && !!r.url.trim(),
  });

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Click a request in the sidebar to open it.
      </div>
    );
  }
```

(Remove the lower duplicate declarations of `project`, `envName`, `isGraphql`.)

Then update the `<SchemaPanel>` usage to pass props from `schemaState`:

```tsx
                <SchemaPanel
                  status={schemaState.status}
                  introspection={schemaState.introspection}
                  error={schemaState.error}
                  onRefresh={schemaState.refresh}
                  onClose={() => setShowSchema(false)}
                />
```

(Remove the now-unused `request`, `projectPath`, `envName` props from `<SchemaPanel>` — they no longer exist on the interface.)

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS. If it fails on `Request` not imported in `RequestEditor.tsx`, add it: it is already imported on the existing `import type { Auth, Body, HttpMethod, KeyValue, Request } from '@/shared/types';` line — no change needed.

- [ ] **Step 4: Run all renderer tests to confirm nothing else broke**

Run: `npm test -- --run`
Expected: PASS (existing tests continue to pass; we haven't added component tests yet).

- [ ] **Step 5: Manually start the app to smoke-test**

Run: `npm start` and confirm:
- A non-graphql request still opens normally.
- A graphql request opens; clicking the BookOpen button shows loading then schema (or error).
- Clicking refresh in the schema panel re-fetches.

If any regression, fix it in this task. Then quit the app.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/components/RequestEditor.tsx src/renderer/components/schema/SchemaPanel.tsx
git commit -m "refactor(schema): drive SchemaPanel from useGraphqlSchema hook"
```

---

## Task 6: Wire schema into the GraphQL query editor (autocomplete)

**Files:**
- Modify: `src/renderer/components/editor/CodeEditor.tsx`
- Modify: `src/renderer/components/editor/GraphqlPanel.tsx`
- Modify: `src/renderer/components/RequestEditor.tsx`

- [ ] **Step 1: Extend `CodeEditor` with `schema` prop and `updateSchema` effect**

In `src/renderer/components/editor/CodeEditor.tsx`:

Replace the imports block at the top with:

```tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirrorReact from '@uiw/react-codemirror';
import { EditorView, hoverTooltip } from '@codemirror/view';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { graphql, updateSchema } from 'cm6-graphql';
import { linter } from '@codemirror/lint';
import type { GraphQLSchema } from 'graphql';
import { useThemeStore } from '@/renderer/state/themeStore';
import { cn } from '@/renderer/lib/cn';
import { editorThemeDark, editorThemeLight } from './editorTheme';
```

Update the `Props` interface:

```tsx
interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: CodeEditorLanguage;
  wrap?: boolean;
  className?: string;
  placeholder?: string;
  /** When provided, hovering a {{var}} token shows a tooltip with the resolved value. */
  envVars?: Record<string, string>;
  /** GraphQL schema for autocomplete (only used when language === 'graphql'). */
  schema?: GraphQLSchema;
}
```

Update the `CodeEditor` function: accept `schema`, store `EditorView` in a ref, build extensions with the *initial* schema, push later schema changes via `updateSchema`, and flip `autocompletion: true`:

```tsx
export function CodeEditor({ value, onChange, language, wrap = true, className, placeholder, envVars, schema }: Props) {
  const isDark = useIsDark();
  const readOnly = onChange === undefined;
  const viewRef = useRef<EditorView | null>(null);
  const initialSchemaRef = useRef<GraphQLSchema | undefined>(schema);

  const extensions = useMemo(() => {
    const exts = [];
    if (language === 'json') {
      exts.push(json());
      exts.push(linter(jsonParseLinter()));
    } else if (language === 'graphql') {
      exts.push(graphql(initialSchemaRef.current));
    }
    if (wrap) exts.push(EditorView.lineWrapping);
    if (envVars) exts.push(buildVariableHover(envVars));
    return exts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, wrap, envVars]);

  useEffect(() => {
    if (language !== 'graphql') return;
    const view = viewRef.current;
    if (!view) return;
    updateSchema(view, schema);
  }, [schema, language]);

  return (
    <CodeMirrorReact
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      theme={isDark ? editorThemeDark : editorThemeLight}
      extensions={extensions}
      placeholder={placeholder}
      onCreateEditor={(view) => { viewRef.current = view; }}
      className={cn('h-full overflow-hidden rounded-md border border-border', className)}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        bracketMatching: true,
        foldGutter: false,
        autocompletion: true,
        searchKeymap: true,
        history: true,
      }}
    />
  );
}
```

- [ ] **Step 2: Thread `schema` through `GraphqlPanel`**

In `src/renderer/components/editor/GraphqlPanel.tsx`:

Add to imports at top:

```tsx
import type { GraphQLSchema } from 'graphql';
```

Update `Props`:

```tsx
interface Props {
  query: string;
  variables: string;
  onQueryChange: (q: string) => void;
  onVariablesChange: (v: string) => void;
  envVars?: Record<string, string>;
  schema?: GraphQLSchema;
}
```

Update the function signature and pass `schema` to the query editor:

```tsx
export function GraphqlPanel({ query, variables, onQueryChange, onVariablesChange, envVars, schema }: Props) {
```

Then in the query `<CodeEditor>` add the prop:

```tsx
          <CodeEditor
            value={query}
            onChange={onQueryChange}
            language="graphql"
            wrap={wrap}
            envVars={envVars}
            schema={schema}
            placeholder="query Example { user(id: 1) { name email } }"
          />
```

- [ ] **Step 3: Pass `schema` from `RequestEditor`**

In `src/renderer/components/RequestEditor.tsx`, find the `<GraphqlPanel ... />` invocation and add `schema={schemaState.schema}`:

```tsx
                <GraphqlPanel
                  query={r.graphql?.query ?? ''}
                  variables={r.graphql?.variables ?? ''}
                  onQueryChange={(q) => setPatch({ graphql: { query: q, variables: r.graphql?.variables ?? '' } })}
                  onVariablesChange={(v) => setPatch({ graphql: { query: r.graphql?.query ?? '', variables: v } })}
                  envVars={envVars}
                  schema={schemaState.schema}
                />
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Run tests**

Run: `npm test -- --run`
Expected: PASS (no new tests, existing pass).

- [ ] **Step 6: Manual smoke test**

Run: `npm start`. Open a graphql request:
- After a moment, type `query { ` and press Ctrl-Space → root field names appear.
- Inside a field's selection set, Ctrl-Space → that type's fields appear.
- Edit the URL — autocomplete should reflect the new schema after the new fetch resolves.

Quit the app.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/components/editor/CodeEditor.tsx \
        src/renderer/components/editor/GraphqlPanel.tsx \
        src/renderer/components/RequestEditor.tsx
git commit -m "feat(graphql): wire schema-driven autocomplete in query editor"
```

---

## Task 7: Variables completion — `extractVarDefs`

**Files:**
- Create: `src/renderer/components/editor/variablesCompletion.ts`
- Create: `src/test/variablesCompletion.test.ts`

This task implements only the GraphQL parsing helper. Subsequent tasks add the cursor scanner, the completions builder, and the CodeMirror integration.

- [ ] **Step 1: Write the failing test**

Write `src/test/variablesCompletion.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { extractVarDefs } from '@/renderer/components/editor/variablesCompletion';

describe('extractVarDefs', () => {
  it('returns null when query does not parse', () => {
    expect(extractVarDefs('query {{{')).toBeNull();
  });

  it('returns empty array when no variables', () => {
    expect(extractVarDefs('query Q { me { id } }')).toEqual([]);
  });

  it('extracts simple scalars with nullability', () => {
    const defs = extractVarDefs('query Q($id: ID!, $name: String) { me { id } }');
    expect(defs).toEqual([
      { name: 'id', typeName: 'ID', nonNull: true, isList: false, listInnerNonNull: false },
      { name: 'name', typeName: 'String', nonNull: false, isList: false, listInnerNonNull: false },
    ]);
  });

  it('extracts list types with inner nullability', () => {
    const defs = extractVarDefs('query Q($tags: [String!]!) { x }');
    expect(defs).toEqual([
      { name: 'tags', typeName: 'String', nonNull: true, isList: true, listInnerNonNull: true },
    ]);
  });

  it('unions variable definitions across multiple operations', () => {
    const defs = extractVarDefs('query A($a: Int) { x } query B($b: String) { y }');
    expect(defs?.map((d) => d.name)).toEqual(['a', 'b']);
  });

  it('memoizes on identical query string', () => {
    const q = 'query Q($id: ID!) { x }';
    const a = extractVarDefs(q);
    const b = extractVarDefs(q);
    expect(a).toBe(b);
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `extractVarDefs`**

Write `src/renderer/components/editor/variablesCompletion.ts`:

```ts
import { parse, type DocumentNode, type TypeNode } from 'graphql';

export interface VarDef {
  name: string;
  typeName: string;
  nonNull: boolean;
  isList: boolean;
  listInnerNonNull: boolean;
}

const flattenType = (t: TypeNode): { typeName: string; nonNull: boolean; isList: boolean; listInnerNonNull: boolean } => {
  let nonNull = false;
  let isList = false;
  let listInnerNonNull = false;
  let cur: TypeNode = t;
  if (cur.kind === 'NonNullType') { nonNull = true; cur = cur.type; }
  if (cur.kind === 'ListType') {
    isList = true;
    let inner: TypeNode = cur.type;
    if (inner.kind === 'NonNullType') { listInnerNonNull = true; inner = inner.type; }
    if (inner.kind === 'NamedType') return { typeName: inner.name.value, nonNull, isList, listInnerNonNull };
    return { typeName: 'Unknown', nonNull, isList, listInnerNonNull };
  }
  if (cur.kind === 'NamedType') return { typeName: cur.name.value, nonNull, isList, listInnerNonNull };
  return { typeName: 'Unknown', nonNull, isList, listInnerNonNull };
};

const cache: { q: string; defs: VarDef[] | null } = { q: ' ', defs: null };

export function extractVarDefs(query: string): VarDef[] | null {
  if (cache.q === query) return cache.defs;
  let doc: DocumentNode;
  try { doc = parse(query); } catch { cache.q = query; cache.defs = null; return null; }
  const defs: VarDef[] = [];
  const seen = new Set<string>();
  for (const def of doc.definitions) {
    if (def.kind !== 'OperationDefinition' || !def.variableDefinitions) continue;
    for (const v of def.variableDefinitions) {
      const name = v.variable.name.value;
      if (seen.has(name)) continue;
      seen.add(name);
      const t = flattenType(v.type);
      defs.push({ name, ...t });
    }
  }
  cache.q = query;
  cache.defs = defs;
  return defs;
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/editor/variablesCompletion.ts src/test/variablesCompletion.test.ts
git commit -m "feat(vars): extract GraphQL variable definitions from query"
```

---

## Task 8: Variables completion — cursor scanner

**Files:**
- Modify: `src/renderer/components/editor/variablesCompletion.ts`
- Modify: `src/test/variablesCompletion.test.ts`

A small hand-rolled scanner: given a string and cursor offset, decide whether the cursor is at a top-level key, the value of a top-level key, or somewhere else.

- [ ] **Step 1: Write the failing tests**

Append to `src/test/variablesCompletion.test.ts`:

```ts
import { scanCtx } from '@/renderer/components/editor/variablesCompletion';

describe('scanCtx', () => {
  const at = (s: string) => {
    const pos = s.indexOf('|');
    return scanCtx(s.replace('|', ''), pos);
  };

  it('top-key in empty object', () => {
    expect(at('{|}')).toEqual({ kind: 'top-key', existingKeys: new Set() });
  });

  it('top-key after comma collects existing keys', () => {
    expect(at('{ "id": 1, |}')).toEqual({ kind: 'top-key', existingKeys: new Set(['id']) });
  });

  it('top-key replacing partial token excludes current word', () => {
    expect(at('{ "id": 1, "fi|"}')).toEqual({ kind: 'top-key', existingKeys: new Set(['id']) });
  });

  it('value after colon', () => {
    expect(at('{ "id": |}')).toEqual({ kind: 'value', varName: 'id' });
  });

  it('inside string value is "other"', () => {
    expect(at('{ "name": "ann|"}').kind).toBe('other');
  });

  it('nested object is "other"', () => {
    expect(at('{ "filter": { "name": |}}').kind).toBe('other');
  });

  it('inside array is "other"', () => {
    expect(at('{ "tags": [|]}').kind).toBe('other');
  });

  it('empty document is top-key', () => {
    expect(at('|')).toEqual({ kind: 'top-key', existingKeys: new Set() });
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: FAIL — `scanCtx` not exported.

- [ ] **Step 3: Implement `scanCtx`**

Append to `src/renderer/components/editor/variablesCompletion.ts`:

```ts
export type ScanCtx =
  | { kind: 'top-key'; existingKeys: Set<string> }
  | { kind: 'value'; varName: string }
  | { kind: 'other' };

interface Frame { container: '{' | '['; lastKey: string | null; afterColon: boolean; keys: Set<string> }

export function scanCtx(doc: string, pos: number): ScanCtx {
  const stack: Frame[] = [];
  let inString = false;
  let stringStart = -1;
  let lastStringStart = -1;
  let lastStringEnd = -1;

  const top = (): Frame | undefined => stack[stack.length - 1];

  for (let i = 0; i < pos; i++) {
    const ch = doc[i];
    if (inString) {
      if (ch === '\\') { i++; continue; }
      if (ch === '"') {
        inString = false;
        lastStringStart = stringStart;
        lastStringEnd = i;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      stringStart = i;
      continue;
    }
    if (ch === '{' || ch === '[') {
      stack.push({ container: ch, lastKey: null, afterColon: false, keys: new Set() });
      continue;
    }
    if (ch === '}' || ch === ']') {
      stack.pop();
      continue;
    }
    if (ch === ':') {
      const f = top();
      if (f && f.container === '{') {
        f.afterColon = true;
        if (lastStringStart >= 0 && lastStringEnd >= 0) {
          f.lastKey = doc.slice(lastStringStart + 1, lastStringEnd);
        }
      }
      continue;
    }
    if (ch === ',') {
      const f = top();
      if (f) {
        if (f.container === '{' && f.lastKey !== null) f.keys.add(f.lastKey);
        f.afterColon = false;
        f.lastKey = null;
      }
      continue;
    }
  }

  if (inString) return { kind: 'other' };

  if (stack.length === 0) return { kind: 'top-key', existingKeys: new Set() };
  if (stack.length > 1) return { kind: 'other' };
  const f = stack[0];
  if (f.container !== '{') return { kind: 'other' };

  if (f.afterColon) {
    if (f.lastKey === null) return { kind: 'other' };
    return { kind: 'value', varName: f.lastKey };
  }
  return { kind: 'top-key', existingKeys: f.keys };
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: PASS (14 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/editor/variablesCompletion.ts src/test/variablesCompletion.test.ts
git commit -m "feat(vars): cursor-context scanner for JSON variables editor"
```

---

## Task 9: Variables completion — completions builder + CompletionSource factory

**Files:**
- Modify: `src/renderer/components/editor/variablesCompletion.ts`
- Modify: `src/test/variablesCompletion.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/test/variablesCompletion.test.ts`:

```ts
import { buildVarsCompletions } from '@/renderer/components/editor/variablesCompletion';
import { buildSchema } from 'graphql';

const fixtureSchema = buildSchema(`
  enum Role { ADMIN MEMBER GUEST }
  input UserFilter { name: String, role: Role }
  type Query {
    users(role: Role!, filter: UserFilter, ids: [ID!]!, active: Boolean): [String]
  }
`);

describe('buildVarsCompletions', () => {
  it('top-key suggests missing vars with type-derived defaults', () => {
    const defs = extractVarDefs('query Q($id: ID!, $count: Int, $on: Boolean!) { x }')!;
    const out = buildVarsCompletions(
      { kind: 'top-key', existingKeys: new Set() },
      defs,
      fixtureSchema,
    );
    expect(out.map((c) => ({ label: c.label, apply: c.apply }))).toEqual([
      { label: 'id', apply: '"id": ""' },
      { label: 'count', apply: '"count": 0' },
      { label: 'on', apply: '"on": false' },
    ]);
  });

  it('top-key omits already-present keys', () => {
    const defs = extractVarDefs('query Q($id: ID!, $name: String) { x }')!;
    const out = buildVarsCompletions(
      { kind: 'top-key', existingKeys: new Set(['id']) },
      defs,
      fixtureSchema,
    );
    expect(out.map((c) => c.label)).toEqual(['name']);
  });

  it('top-key default for list is []', () => {
    const defs = extractVarDefs('query Q($ids: [ID!]!) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"ids": []');
  });

  it('top-key default for input object is {}', () => {
    const defs = extractVarDefs('query Q($filter: UserFilter) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"filter": {}');
  });

  it('top-key default for enum is first enum value as JSON string', () => {
    const defs = extractVarDefs('query Q($role: Role!) { x }')!;
    const [c] = buildVarsCompletions({ kind: 'top-key', existingKeys: new Set() }, defs, fixtureSchema);
    expect(c.apply).toBe('"role": "ADMIN"');
  });

  it('value position for enum returns enum members', () => {
    const defs = extractVarDefs('query Q($role: Role!) { x }')!;
    const out = buildVarsCompletions({ kind: 'value', varName: 'role' }, defs, fixtureSchema);
    expect(out.map((c) => c.apply)).toEqual(['"ADMIN"', '"MEMBER"', '"GUEST"']);
  });

  it('value position for boolean returns true/false', () => {
    const defs = extractVarDefs('query Q($active: Boolean) { x }')!;
    const out = buildVarsCompletions({ kind: 'value', varName: 'active' }, defs, fixtureSchema);
    expect(out.map((c) => c.apply)).toEqual(['true', 'false']);
  });

  it('value position for unknown var returns nothing', () => {
    const defs = extractVarDefs('query Q($id: ID!) { x }')!;
    expect(buildVarsCompletions({ kind: 'value', varName: 'missing' }, defs, fixtureSchema)).toEqual([]);
  });

  it('value position without schema returns booleans only', () => {
    const defs = extractVarDefs('query Q($active: Boolean, $role: Role) { x }')!;
    expect(buildVarsCompletions({ kind: 'value', varName: 'active' }, defs, undefined)
      .map((c) => c.apply)).toEqual(['true', 'false']);
    expect(buildVarsCompletions({ kind: 'value', varName: 'role' }, defs, undefined)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: FAIL — `buildVarsCompletions` not exported.

- [ ] **Step 3: Implement `buildVarsCompletions`**

Append to `src/renderer/components/editor/variablesCompletion.ts`:

```ts
import { GraphQLEnumType, type GraphQLSchema } from 'graphql';

export interface VarCompletion { label: string; detail: string; apply: string }

const prettyType = (def: VarDef): string => {
  let s = def.typeName;
  if (def.isList) s = `[${s}${def.listInnerNonNull ? '!' : ''}]`;
  if (def.nonNull) s = `${s}!`;
  return s;
};

const SCALAR_DEFAULTS: Record<string, string> = {
  Int: '0',
  Float: '0',
  String: '""',
  ID: '""',
  Boolean: 'false',
};

const defaultValueLiteral = (def: VarDef, schema?: GraphQLSchema): string => {
  if (def.isList) return '[]';
  if (schema) {
    const t = schema.getType(def.typeName);
    if (t instanceof GraphQLEnumType) {
      const first = t.getValues()[0];
      return first ? JSON.stringify(first.name) : 'null';
    }
    if (t && 'getFields' in t && typeof (t as { getFields: unknown }).getFields === 'function') {
      return '{}';
    }
  }
  const scalar = SCALAR_DEFAULTS[def.typeName];
  if (scalar !== undefined) return scalar;
  return def.nonNull ? '{}' : 'null';
};

export function buildVarsCompletions(
  ctx: ScanCtx,
  defs: VarDef[],
  schema: GraphQLSchema | undefined,
): VarCompletion[] {
  if (ctx.kind === 'other') return [];
  if (ctx.kind === 'top-key') {
    return defs
      .filter((d) => !ctx.existingKeys.has(d.name))
      .map((d) => ({
        label: d.name,
        detail: prettyType(d),
        apply: `"${d.name}": ${defaultValueLiteral(d, schema)}`,
      }));
  }
  // value
  const def = defs.find((d) => d.name === ctx.varName);
  if (!def) return [];
  if (def.typeName === 'Boolean') {
    return [
      { label: 'true', detail: 'Boolean', apply: 'true' },
      { label: 'false', detail: 'Boolean', apply: 'false' },
    ];
  }
  if (!schema) return [];
  const t = schema.getType(def.typeName);
  if (t instanceof GraphQLEnumType) {
    return t.getValues().map((v) => ({
      label: v.name,
      detail: def.typeName,
      apply: JSON.stringify(v.name),
    }));
  }
  return [];
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: PASS (23 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/editor/variablesCompletion.ts src/test/variablesCompletion.test.ts
git commit -m "feat(vars): build type-aware completions for JSON variables editor"
```

---

## Task 10: Variables completion — CodeMirror `CompletionSource` adapter

**Files:**
- Modify: `src/renderer/components/editor/variablesCompletion.ts`
- Modify: `src/test/variablesCompletion.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/test/variablesCompletion.test.ts`:

```ts
import { buildVariablesCompletionSource } from '@/renderer/components/editor/variablesCompletion';
import { EditorState } from '@codemirror/state';
import type { CompletionContext } from '@codemirror/autocomplete';

const makeCtx = (doc: string, pos: number, explicit = true): CompletionContext => {
  const state = EditorState.create({ doc });
  const wordRe = /\w+/;
  return {
    state,
    pos,
    explicit,
    matchBefore: (re: RegExp) => {
      const line = state.doc.lineAt(pos);
      const slice = state.doc.sliceString(line.from, pos);
      const match = re.exec(slice);
      if (!match) return null;
      const from = line.from + slice.lastIndexOf(match[0]);
      return { from, to: pos, text: match[0] };
    },
    tokenBefore: () => null,
    aborted: false,
  } as unknown as CompletionContext;
};

describe('buildVariablesCompletionSource', () => {
  it('returns null when query does not parse', () => {
    const src = buildVariablesCompletionSource(() => '{{{', () => undefined);
    expect(src(makeCtx('{ "|" }', 3))).toBeNull();
  });

  it('returns null when no completions apply', () => {
    const src = buildVariablesCompletionSource(
      () => 'query Q($id: ID!) { x }',
      () => undefined,
    );
    const result = src(makeCtx('{ "id": "ann|"', 12));
    // inside string value → "other" → no completions
    expect(result).toBeNull();
  });

  it('returns completions at top-key position', () => {
    const src = buildVariablesCompletionSource(
      () => 'query Q($id: ID!) { x }',
      () => undefined,
    );
    const result = src(makeCtx('{|}', 1));
    expect(result).not.toBeNull();
    expect(result!.options.map((o) => o.label)).toEqual(['id']);
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: FAIL — `buildVariablesCompletionSource` not exported.

- [ ] **Step 3: Implement the CompletionSource factory**

Append to `src/renderer/components/editor/variablesCompletion.ts`:

```ts
import type { CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';

export function buildVariablesCompletionSource(
  getQuery: () => string,
  getSchema: () => GraphQLSchema | undefined,
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const query = getQuery();
    const defs = extractVarDefs(query);
    if (!defs) return null;

    const ctx = scanCtx(context.state.doc.toString(), context.pos);
    const completions = buildVarsCompletions(ctx, defs, getSchema());
    if (completions.length === 0) return null;

    const word = context.matchBefore(/"?\w*/);
    const from = word ? word.from : context.pos;

    return {
      from,
      to: context.pos,
      validFor: /^"?\w*$/,
      options: completions.map((c) => ({
        label: c.label,
        detail: c.detail,
        apply: c.apply,
        type: ctx.kind === 'top-key' ? 'property' : 'enum',
      })),
    };
  };
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run src/test/variablesCompletion.test.ts`
Expected: PASS (26 tests total).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/editor/variablesCompletion.ts src/test/variablesCompletion.test.ts
git commit -m "feat(vars): CodeMirror CompletionSource adapter"
```

---

## Task 11: Wire variables completion into `CodeEditor`

**Files:**
- Modify: `src/renderer/components/editor/CodeEditor.tsx`
- Modify: `src/renderer/components/editor/GraphqlPanel.tsx`

- [ ] **Step 1: Add `query` prop and wire completion extension**

In `src/renderer/components/editor/CodeEditor.tsx`:

Update imports to add autocompletion + the factory:

```tsx
import { autocompletion } from '@codemirror/autocomplete';
import { buildVariablesCompletionSource } from './variablesCompletion';
```

Update `Props`:

```tsx
interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: CodeEditorLanguage;
  wrap?: boolean;
  className?: string;
  placeholder?: string;
  envVars?: Record<string, string>;
  schema?: GraphQLSchema;
  /** When set on a JSON editor, drives variable-name + value autocomplete from this query. */
  query?: string;
}
```

Update the function. Add refs that the completion source closes over and a `useEffect` to keep them current:

```tsx
export function CodeEditor({ value, onChange, language, wrap = true, className, placeholder, envVars, schema, query }: Props) {
  const isDark = useIsDark();
  const readOnly = onChange === undefined;
  const viewRef = useRef<EditorView | null>(null);
  const initialSchemaRef = useRef<GraphQLSchema | undefined>(schema);
  const queryRef = useRef<string>(query ?? '');
  const schemaRef = useRef<GraphQLSchema | undefined>(schema);

  useEffect(() => { queryRef.current = query ?? ''; }, [query]);
  useEffect(() => { schemaRef.current = schema; }, [schema]);

  const extensions = useMemo(() => {
    const exts = [];
    if (language === 'json') {
      exts.push(json());
      exts.push(linter(jsonParseLinter()));
      if (query !== undefined) {
        const source = buildVariablesCompletionSource(() => queryRef.current, () => schemaRef.current);
        exts.push(autocompletion({ override: [source] }));
      }
    } else if (language === 'graphql') {
      exts.push(graphql(initialSchemaRef.current));
    }
    if (wrap) exts.push(EditorView.lineWrapping);
    if (envVars) exts.push(buildVariableHover(envVars));
    return exts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, wrap, envVars, query !== undefined]);
  // ^ Note: we depend on whether `query` is provided (boolean), not its value.
  //   The actual current query is read via queryRef so completion reconfiguration
  //   isn't needed on every keystroke.
```

(Keep the existing `useEffect` that calls `updateSchema` and the `return <CodeMirrorReact …>` block as in Task 6.)

- [ ] **Step 2: Pass `query` to the variables `CodeEditor` in `GraphqlPanel`**

In `src/renderer/components/editor/GraphqlPanel.tsx`, update the variables `<CodeEditor>`:

```tsx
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
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Run all tests**

Run: `npm test -- --run`
Expected: PASS (existing + new variables-completion tests).

- [ ] **Step 5: Manual smoke test**

Run: `npm start`. Open a graphql request:
- Add `($id: ID!, $role: Role!)` to the query.
- Switch to the variables editor. Type `{` then Ctrl-Space → `id` and `role` appear with type detail.
- Pick `id` → editor inserts `"id": ""`.
- Move cursor inside `: |`. Ctrl-Space at the value position for `role` → enum members appear.
- Add a syntax error to the query (e.g. `query {{{`). Ctrl-Space in variables → no suggestions.
- Fix the query → suggestions return.

Quit the app.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/components/editor/CodeEditor.tsx src/renderer/components/editor/GraphqlPanel.tsx
git commit -m "feat(vars): variables editor autocomplete from query + schema"
```

---

## Task 12: Final pass — type-check, tests, lint, smoke

**Files:** none

- [ ] **Step 1: Type-check the whole project**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 2: Run the full test suite**

Run: `npm test -- --run`
Expected: PASS.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: PASS (no new errors).

- [ ] **Step 4: Final smoke test in the running app**

Run: `npm start`. Verify in order:
- Non-graphql request still works (sanity).
- Graphql request → schema panel loads automatically when URL is set, even before opening the panel.
- Schema panel shows the same loading state as the editor (both come from the store).
- Query editor: Ctrl-Space gives schema-aware suggestions.
- Variables editor: top-level keys come from `$vars`; enum-typed values offer enum members.
- Editing the URL (changing host) triggers a new fetch; autocomplete updates after it lands.
- Refresh button in the schema panel re-introspects.
- Switching environments invalidates the cache by changing the cache key.

- [ ] **Step 5: No commit needed if previous tasks were committed**

If anything had to be tweaked during the smoke test, commit the fix:

```bash
git add -A
git commit -m "chore: post-merge fixups for graphql autocomplete"
```

---

## Self-review checklist (already run by the planner)

- Spec coverage: schema store ✓ (Tasks 1-3), `useGraphqlSchema` hook ✓ (Task 4), `RequestEditor` + `SchemaPanel` rewire ✓ (Task 5), `cm6-graphql` schema wiring ✓ (Task 6), variable extraction ✓ (Task 7), cursor scanner ✓ (Task 8), completions builder ✓ (Task 9), CompletionSource factory ✓ (Task 10), variables editor wiring ✓ (Task 11), final smoke ✓ (Task 12).
- No placeholders, no "TBD", no "similar to Task N".
- Type names consistent: `VarDef`, `ScanCtx`, `VarCompletion`, `SchemaEntry`, `CacheKey`, `makeCacheKey`, `useSchemaStore`, `useGraphqlSchema`, `extractVarDefs`, `scanCtx`, `buildVarsCompletions`, `buildVariablesCompletionSource`. All match across tasks.
