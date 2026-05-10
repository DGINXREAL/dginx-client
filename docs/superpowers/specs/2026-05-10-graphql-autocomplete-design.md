# GraphQL Autocomplete — Design

Add schema-driven autocomplete to the GraphQL query editor and variable-name + type-aware value autocomplete to the variables JSON editor.

## Problem

The GraphQL query editor (`CodeEditor` with `language: 'graphql'`) and the variables editor (`CodeEditor` with `language: 'json'`) currently have no autocomplete. Schema introspection already works but is owned entirely by `SchemaPanel`'s local state — it lives only while the panel is open and is unavailable to anything else. The variables editor has no awareness of the operation's `$variables` declarations and so cannot help the user fill them in.

## Goals

- Schema-driven autocomplete in the query editor (fields, arguments, directives, fragments) using `cm6-graphql`'s built-in completion.
- Variable-name autocomplete (top-level keys) plus type-aware value autocomplete (enum members, booleans, default scaffolds) in the variables JSON editor.
- Schema is loaded automatically in the background when a GraphQL request becomes active and has a URL — no need to open the schema panel first.
- Schema is shared across `SchemaPanel`, the query editor, and the variables editor (single fetch, single source of truth).
- Schema cache keyed by `(projectPath, envName, resolvedUrl)`. Switching env or editing the URL naturally invalidates.

## Non-goals

- Live schema watching / periodic refresh. Manual refresh button covers staleness.
- Snippet completions for whole operations or "fill all fields" beyond what `cm6-graphql` ships.
- Autocomplete for inline JSON inside *response* viewers or any other editor.
- Validation/linting of the variables JSON against the schema (separate feature; this spec is autocomplete only).
- Refetching schema on header/auth changes. Manual refresh covers auth-gated introspection edge cases.

---

## Architecture

Three new units, plus targeted edits to four existing files.

### New units

1. **`src/renderer/state/schemaStore.ts`** — Zustand store, single source of truth for introspected schemas.
2. **`src/renderer/lib/useGraphqlSchema.ts`** — hook that computes the cache key from a request and triggers `fetchIfMissing`.
3. **`src/renderer/components/editor/variablesCompletion.ts`** — pure `CompletionSource` factory for the variables editor.

### Edited files

- **`src/renderer/components/RequestEditor.tsx`** — drives the hook so background fetching starts as soon as a GraphQL tab is active; passes `schema` down.
- **`src/renderer/components/editor/GraphqlPanel.tsx`** — accepts `schema`, threads it to the query editor and threads `query` to the variables editor.
- **`src/renderer/components/editor/CodeEditor.tsx`** — accepts optional `schema` and `query`; wires `cm6-graphql` schema (with `updateSchema` for async arrival) and the variables completion extension; flips `autocompletion: true`.
- **`src/renderer/components/schema/SchemaPanel.tsx`** — drops local state; becomes pure presentation driven by props from `RequestEditor`.

### Data flow on a fresh GraphQL tab

```
RequestEditor mounts
  └─ useGraphqlSchema(req, project, env)
       └─ schemaStore.fetchIfMissing(key, input)
            └─ api.schema.introspect → buildClientSchema → store.entries[key] = { status:'ready', schema, introspection }

CodeEditor (graphql) renders without schema initially
  └─ on schema arrival: cm6-graphql.updateSchema(view, schema)  ← no remount

SchemaPanel (when open) is rendered with status/error/introspection passed down by RequestEditor

CodeEditor (json variables) registers completion source closing over query + schema refs
```

---

## `schemaStore`

```ts
type CacheKey = string;  // `${projectPath ?? ''}|${envName ?? ''}|${resolvedUrl}`

type SchemaEntry =
  | { status: 'loading' }
  | { status: 'ready'; introspection: IntrospectionQuery; schema: GraphQLSchema }
  | { status: 'error'; error: string };

interface SchemaStore {
  entries: Map<CacheKey, SchemaEntry>;
  order: CacheKey[];                            // for LRU eviction (cap 16)
  inFlight: Map<CacheKey, Promise<void>>;       // dedupes concurrent fetches
  getEntry(key: CacheKey): SchemaEntry | undefined;
  fetchIfMissing(key: CacheKey, input: IntrospectInput): Promise<void>;
  refresh(key: CacheKey, input: IntrospectInput): Promise<void>;
}
```

Key choices:

- **Resolved URL in the cache key.** Two requests pointing at the same backend with different `{{var}}` values still share a single cache entry once resolved.
- **`inFlight` dedupe.** When `SchemaPanel` and `RequestEditor` mount on the same key in the same tick, only one introspection request fires.
- **LRU eviction at cap 16.** Drop oldest from `order` when `entries.size > 16`. Bounded but generous.
- **`buildClientSchema` runs once inside `fetchIfMissing`** when introspection succeeds. The store keeps both shapes — the raw `IntrospectionQuery` for `SchemaTree` (which already takes that shape) and the constructed `GraphQLSchema` for `cm6-graphql` and variables completion. If `buildClientSchema` throws on a malformed introspection result, the entry becomes `status: 'error'` with the thrown message.
- **No `idle` status in the entry.** Absence from the map *is* idle. The hook surfaces `idle` as a derived value when there's no entry yet.
- **`refresh` always refetches** even when cached, and writes a fresh `inFlight` so subsequent reads await the new fetch rather than the previous result.

---

## `useGraphqlSchema` hook

```ts
interface Args {
  request: Request;
  projectPath: string | null;
  envName: string | null;
  enabled: boolean;        // false when not graphql or url is empty
}

interface Result {
  status: 'idle' | 'loading' | 'ready' | 'error';
  schema?: GraphQLSchema;
  introspection?: IntrospectionQuery;
  error?: string;
  refresh: () => void;
}

export function useGraphqlSchema(args: Args): Result;
```

Behavior:

- Computes `resolvedUrl` from `request.url` and the active env vars (same resolver path used elsewhere). If any required `{{var}}` is unresolved, the hook returns `{ status: 'idle' }` and does not call the store. Autocomplete simply stays off until env vars are present — no error noise.
- Computes `cacheKey = ${projectPath ?? ''}|${envName ?? ''}|${resolvedUrl}`.
- `useEffect([cacheKey, enabled])` calls `schemaStore.fetchIfMissing(cacheKey, input)` when `enabled`. The `input` is the `IntrospectInput` shape already used by `api.schema.introspect`.
- Subscribes to `schemaStore` via a zustand selector returning `entries.get(cacheKey)`. Re-renders only when that entry changes.
- `refresh()` calls `schemaStore.refresh(cacheKey, input)`.

URL-bar typing is naturally throttled by selector identity: the cache key only changes when the user has typed something that produces a different resolved URL. No explicit debounce is needed.

Deliberate trade-off: mutating `request.headers` or `request.auth` does **not** refetch. The user clicks the schema panel's refresh button for that case. Documented in this spec rather than hidden.

---

## Editor wiring

### `CodeEditor.tsx`

New optional props:

```ts
interface Props {
  // ...existing
  schema?: GraphQLSchema;       // for graphql language
  query?: string;               // for json language (variables completion)
}
```

Three changes inside:

1. **GraphQL extension wiring.** Build the extensions once with the *initial* schema. Push subsequent schema updates via `cm6-graphql`'s `updateSchema(view, schema)` from a separate `useEffect`. Capture the `EditorView` via `@uiw/react-codemirror`'s `onCreateEditor` callback into a ref. This avoids remounting the editor (which would drop history, scroll, and selection) when the async schema fetch lands.
2. **JSON variables extension.** When `language === 'json'` and `query` is provided, register the custom completion extension. The completion source closes over `queryRef` and `schemaRef` updated in a layout effect on every render, so completion always sees current values without reconfiguring the editor.
3. **Flip `autocompletion: true`** in `basicSetup` so CodeMirror's autocomplete plugin is loaded.

### `GraphqlPanel.tsx`

Adds `schema?: GraphQLSchema` to props. Passes `schema` to the query `CodeEditor` and `query` to the variables `CodeEditor`. Keeps passing `envVars` to both as today.

### `RequestEditor.tsx`

Calls `useGraphqlSchema({ request: r, projectPath: project?.path ?? null, envName, enabled: isGraphql && !!r.url.trim() })`. Passes `schema` to `<GraphqlPanel>`. Passes `status`, `error`, `introspection`, `refresh` to `<SchemaPanel>` so the panel renders without doing its own fetch.

### `SchemaPanel.tsx`

Removes local `useState` and `useEffect` fetch. Becomes pure presentation: `{ status, error, introspection, onRefresh, onClose }`. Existing loading-spinner / error-block / `<SchemaTree>` rendering stays the same — driven by props instead of local state.

---

## Variables completion source

```ts
// src/renderer/components/editor/variablesCompletion.ts
export function buildVariablesCompletionSource(
  getQuery: () => string,
  getSchema: () => GraphQLSchema | undefined,
): CompletionSource;
```

### Step 1 — extract variable definitions

Parse the query inside a try/catch using `graphql.parse`. If parsing throws, return `null` (no completions — "disable until clean"). Otherwise walk every `OperationDefinition.variableDefinitions` (union across all operations in the document):

```ts
type VarDef = { name: string; typeNode: TypeNode; nonNull: boolean; isList: boolean };
```

Memoize on the query string. A module-scope size-1 cache (`{ q: string; result: VarDef[] }`) is sufficient — completion fires per keystroke in the variables editor, but the query string changes only when the user switches to the query editor.

### Step 2 — cursor-context scanner

A small hand-rolled scanner over `state.doc.sliceString(0, pos)`. Tracks brace/bracket depth and string-quote state. Determines whether the cursor sits at a top-level **key**, a top-level **value** (and which key it belongs to), or somewhere else (nested, inside a string value, etc.).

```ts
type Ctx =
  | { kind: 'top-key'; existingKeys: Set<string> }   // typing a key at root level
  | { kind: 'value'; varName: string }               // typing a value for a known key
  | { kind: 'other' };                               // nested, in a string, etc.
```

Why hand-rolled, not `@codemirror/lang-json`'s syntax tree: while typing, the JSON is frequently invalid mid-keystroke, and tree-based context detection stalls. The scanner is ~60 lines and fully unit-testable on plain strings without a CodeMirror runtime.

### Step 3 — completions

**Top-key context.** For each `VarDef` whose name is not in `existingKeys`, emit one completion:

- `label`: `"name"`
- `detail`: pretty-printed type, e.g. `ID!`, `[Int!]`, `UserFilter`
- `apply`: `"name": <default>`

Defaults derived from the type node:

| Type | Default |
|---|---|
| `Int`, `Float` | `0` |
| `String`, `ID` | `""` |
| `Boolean` | `false` |
| List `[T]` | `[]` |
| Input object | `{}` |
| Enum (schema present) | first enum value as a JSON string |
| Enum (schema missing) | `null` |
| Nullable scalar (schema-known) | `null` |

The `from` range used by CodeMirror to replace the partial token is the start of the word being typed (including the leading `"` if the user already typed one). The `apply` string adapts so that whether the user typed `"`, `"i`, or just hit Ctrl-Space at column 0, the result is well-formed.

**Value context.** Look up the variable's underlying named type. With a schema:

- **Enum** → one completion per enum value, label `"VALUE"`, detail = enum name.
- **Boolean** → `true`, `false`.
- Other types → no value completions. Don't get in the user's way with `null` / `""` once they're already typing a value.

Without a schema, only `Boolean` (resolvable from the type node alone) emits value completions; everything else falls through.

**Other context** → no completions.

### Step 4 — registration

Return a CodeMirror completion source with `validFor: /^"?\w*$/` so the popup stays open while the user types alphanumerics. Wire it via `autocompletion({ override: [source] })` so it doesn't fight the default JSON word-completion (which would otherwise suggest random tokens from the buffer).

### Edge cases

- Query has no operation → no vars → no completions.
- Multiple operations → union all variable definitions across them. If two operations declare the same `$name` with different types, last one wins (rare; documented; not worth UI for).
- Query references an enum type the schema doesn't know → fall through to "no value completions" rather than throw.
- User starts typing a key without an opening `"` → completion's `apply` includes the leading `"`.

---

## Testing

### Unit (vitest, no DOM)

**`variablesCompletion.test.ts`**

- `extractVarDefs`: query with `($id: ID!, $filter: UserFilter, $tags: [String!])` → correct names, type nodes, nullability, list-ness.
- `extractVarDefs`: invalid query → `null`.
- `extractVarDefs`: multiple operations → union.
- `scanCtx`: table-driven on hand-built strings:
  - `{ "id": 1, |` → top-key, existingKeys = `{id}`.
  - `{ "id": |` → value of `id`.
  - `{ "id": 1, "fil|"` → top-key (replacement), existingKeys = `{id}`.
  - `{ "name": "ann|` → other (inside string).
  - `{ "filter": { "name": |` → other (nested).
- `buildCompletions` with a fixture schema:
  - Top-key suggests only missing vars with correct defaults per type.
  - Enum value position returns enum members.
  - Boolean value position returns `true`/`false`.
  - Unknown enum → no value completions, no throw.

**`schemaStore.test.ts`**

- `fetchIfMissing` calls `api.schema.introspect` once per key even with concurrent calls (inFlight dedupe).
- On success, entry is `status: 'ready'` with both `introspection` and a `GraphQLSchema`.
- On `api.schema.introspect` failure, entry is `status: 'error'` with the message.
- `buildClientSchema` throwing → `status: 'error'`.
- LRU eviction at cap+1: oldest key is dropped.
- `refresh` always refetches, even when cached.

### Component (RTL)

**`SchemaPanel.test.tsx`** — renders loading / error / tree based on prop status. Calls `onRefresh` when refresh button clicked.

**`CodeEditor.test.tsx`** — when `schema` arrives async, `cm6-graphql.updateSchema` is called on the existing view (mock the module). When `query` is provided on a JSON editor, the variables completion extension is registered.

### Manual smoke

Documented in this spec, not automated:

- Open a graphql request → schema panel loads → typing in `query { ... }` shows root fields on Ctrl-Space.
- Declare `$id` in the query, switch to variables → Ctrl-Space at top-level suggests `id`.
- For an enum-typed variable, value-position Ctrl-Space offers enum members.
- Edit URL → autocomplete updates after introspection completes.
- Query has a syntax error → variables completion goes silent until query is clean.

---

## File summary

**New**

- `src/renderer/state/schemaStore.ts`
- `src/renderer/lib/useGraphqlSchema.ts`
- `src/renderer/components/editor/variablesCompletion.ts`
- `src/renderer/state/schemaStore.test.ts`
- `src/renderer/components/editor/variablesCompletion.test.ts`

**Modified**

- `src/renderer/components/RequestEditor.tsx`
- `src/renderer/components/editor/GraphqlPanel.tsx`
- `src/renderer/components/editor/CodeEditor.tsx`
- `src/renderer/components/schema/SchemaPanel.tsx`
- `src/renderer/components/schema/SchemaPanel.test.tsx` (if exists; otherwise add minimal coverage)

**Deps**

No new runtime dependencies. `graphql`, `cm6-graphql`, `@codemirror/autocomplete` (transitively present via `@uiw/react-codemirror`) cover everything.
