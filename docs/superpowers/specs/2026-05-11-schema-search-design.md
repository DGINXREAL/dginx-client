# Schema Inspector Search — Design

Add a filter-style search to the GraphQL schema inspector side panel: a persistent input under the panel header that prunes the tree to matching rows, force-expands their containers, and highlights the matched substring inside each visible name.

## Problem

The schema inspector (`SchemaPanel` + `SchemaTree`) lists every section of an introspected schema — Queries, Mutations, Subscriptions, Types, Inputs, Enums, Scalars — with collapsible types. For non-trivial schemas (hundreds of types and thousands of fields) there is no way to locate a name without scrolling and manually expanding sections and types. The only navigation aid is clicking a type reference inside a field signature, which only works once the user has already found the field.

## Goals

- A persistent search input rendered under the panel header whenever the schema is loaded.
- Filter the tree to rows whose displayed name matches the query, plus all ancestor containers needed to reach them.
- Highlight the matched substring inside each visible name.
- Force-expand any section/type that contains a match while a query is active, without disturbing the user's manual expansion state — clearing the query restores it.
- Empty-result feedback when a non-empty query matches nothing.

## Non-goals

- Fuzzy matching, regex matching, glob matching. Case-insensitive substring only.
- Per-section filters or a "match scope" picker. Match scopes are fixed: type names, field names (including query/mutation/subscription roots), input field names, enum value names, scalar names.
- Argument-name matching. Args are noisy and the user explicitly excluded them.
- Searching inside return type names from a field row (e.g. searching "User" will not surface `currentUser: User` unless `currentUser` or `User` matches directly — both will, independently, in their respective sections).
- Debouncing. The filter is a single pass over `schema.types` (O(types + fields)); instant feedback wins.
- Auto-focusing the input on panel open. The schema panel may be opened for reading, not searching.
- Persisting the query across panel open/close or app restart. Local component state only.

---

## Architecture

Three new units, plus targeted edits to two existing files.

### New units

1. **`src/renderer/components/schema/filterSchema.ts`** — Pure helper. Takes the same derived data the tree already computes and a normalized query string; returns pruned section lists plus a `forceExpanded` set of section keys and type names.
2. **`src/renderer/components/schema/SchemaSearchInput.tsx`** — Small controlled input with a leading magnifier icon and a trailing clear button. Sized and themed to match the panel.
3. **`src/renderer/components/schema/highlight.tsx`** — `<Highlighted text query />` helper that splits `text` by case-insensitive occurrences of `query` and wraps matches in a styled `<span>`.

### Edited files

- **`src/renderer/components/schema/SchemaPanel.tsx`** — Owns `query` state. Renders `SchemaSearchInput` between the header and the scroll container when `status === 'ready'`. Passes `query` to `SchemaTree`.
- **`src/renderer/components/schema/SchemaTree.tsx`** — Accepts `query` prop. Memoizes filtered data via `filterSchema`. Renders an empty-state row when query is non-empty and nothing matches. Overrides expansion lookups with the computed `forceExpanded` set while a query is active. Uses `<Highlighted>` on the displayed names listed below.

### Why this split

`filterSchema` is the only piece with logic worth unit-testing; isolating it as a pure helper keeps `SchemaTree` a thin render layer over `useMemo`. `SchemaSearchInput` and `<Highlighted>` are tiny presentational pieces but extracting them keeps `SchemaTree` from accumulating more responsibilities — the file is already dense.

---

## Component shapes

### `filterSchema`

```ts
type Section = 'queries' | 'mutations' | 'subscriptions' | 'objects' | 'inputs' | 'enums' | 'scalars';

interface FilterResult {
  queryFields:        ReadonlyArray<IntrospectionField> | null;
  mutationFields:     ReadonlyArray<IntrospectionField> | null;
  subscriptionFields: ReadonlyArray<IntrospectionField> | null;
  objectTypes:        ReadonlyArray<FilteredType>;
  inputTypes:         ReadonlyArray<FilteredType>;
  enumTypes:          ReadonlyArray<FilteredType>;
  scalarTypes:        ReadonlyArray<IntrospectionType>;
  forceExpanded:      { sections: Set<Section>; types: Set<string> };
  hasAnyMatch:        boolean;
}

interface FilteredType {
  type: IntrospectionType;
  /** When non-null, only these child names should render (parent matched via descendants). */
  visibleChildren: ReadonlySet<string> | null;
}
```

Behavior:

- `query.trim().toLowerCase()` is the normalized query.
- If normalized query is empty: return all sections unfiltered (caller treats this as the pre-existing path) and an empty `forceExpanded`.
- Otherwise, per section, retain a row iff its displayed name contains the query, **or** it has at least one matching descendant (relevant for types/inputs/enums).
- When a type is retained because its own name matches, `visibleChildren` is `null` (render all children as today).
- When a type is retained only via descendants, `visibleChildren` is the set of matching child names; the renderer must filter children to that set.
- `forceExpanded.sections` contains every section with ≥1 match. `forceExpanded.types` contains every type with a descendant match (so the renderer auto-expands them).

### `SchemaSearchInput`

Props: `value: string`, `onChange: (v: string) => void`.
Renders an input wrapped in a row with a leading `Search` icon (lucide) and a trailing `X` icon button (only shown when `value.length > 0`). Tailwind classes consistent with the existing panel: ~11–12px, muted-foreground borders, focus ring matching the rest of the app. `Esc` while focused clears the input.

### `<Highlighted>`

Props: `text: string`, `query: string`.
If `query` is empty, returns `text` plain. Otherwise splits on case-insensitive occurrences and wraps each match in `<span class="bg-amber-300/50 dark:bg-amber-500/40 rounded-sm">`. The unhighlighted portions preserve their parent's styling (no extra span). Stable React `key`s come from segment indices.

### `SchemaPanel` changes

```tsx
const [query, setQuery] = useState('');
// ...
{status === 'ready' && introspection && (
  <SchemaSearchInput value={query} onChange={setQuery} />
)}
<div className="flex-1 overflow-auto">
  {/* existing branches */}
  {status === 'ready' && introspection && (
    <SchemaTree introspection={introspection} query={query} />
  )}
</div>
```

The search input is rendered outside the `overflow-auto` scroll container so it stays visible while the tree scrolls.

### `SchemaTree` changes

- New prop: `query: string`.
- Existing `derived` memo is replaced by a memo that calls `filterSchema(introspection, query)`.
- Existing `expandedTypes` / `expandedSections` state is kept. New helpers wrap reads:
  - `isSectionExpanded(key)` → `query.trim() ? forceExpanded.sections.has(key) : expandedSections.has(key)`.
  - `isTypeExpanded(name)` → `query.trim() ? forceExpanded.types.has(name) || typeMatchesByName(name) : expandedTypes.has(name)`.
  - For "matched by name" types we expand the same way as today's manual expansion — show all children. The renderer learns this from `visibleChildren === null`.
- The context value (`SchemaNavContextValue`) exposes the effective `isExpanded` functions instead of raw sets. `Section` and `CollapsibleType` consume those.
- When a `FilteredType` has `visibleChildren !== null`, the `CollapsibleType` filters its rendered fields/input fields/enum values to that set.
- UNION types have no fields to descend into; they only match by their own name and always carry `visibleChildren: null`. The existing renderer already treats them as leaf-like (its `hasFields` check is false for unions), so no special-casing is needed.
- Names rendered through `<Highlighted text={name} query={query} />`:
  - `FieldRow`'s `field.name` (queries / mutations / subscriptions / object fields)
  - `CollapsibleType`'s `type.name`
  - Input field name
  - Enum value name
  - `ScalarRow`'s `type.name`
  - Type-reference links inside `<TypeRefNode>` are **not** highlighted (they are navigation targets, not the row's identity).
- Empty state: when the normalized query is non-empty and `hasAnyMatch` is false, render a single muted row inside the scroll area: `No matches for "<query>".`

### Interaction edge cases

- Manual section/type expand/collapse while a query is active: the click still updates `expandedSections` / `expandedTypes` (so the user's "real" state evolves), but the effective expansion remains `forceExpanded`-driven until the query is cleared. After clearing, those changes are reflected. (Trade-off: a user who collapses a section during search sees no immediate effect. Acceptable for v1; the alternative — mutating force-expanded sets per-click — is messy and rarely needed.)
- `navigateTo(typeName)` already expands the target section + type. Behavior unchanged. If the user has an active query and clicks a type reference, the target may not be in the filtered tree; the existing scroll-into-view will silently no-op. Acceptable.

---

## Match rules (reference)

| Row | Matched name |
|---|---|
| Query/Mutation/Subscription field | field name |
| Object/Interface/Union type | type name |
| Field inside an object/interface | field name |
| Input object type | type name |
| Field inside an input object | input field name |
| Enum type | type name |
| Enum value | enum value name |
| Scalar | scalar name |

Argument names, description text, deprecation reasons, directive names: not matched.

---

## Testing

`filterSchema.test.ts` covers the pure helper with a hand-rolled minimal `IntrospectionQuery`:

- Empty query → unfiltered sections, empty `forceExpanded`, `hasAnyMatch: false`.
- Whitespace-only query → same as empty.
- Type name match → type appears in its section with `visibleChildren: null`, parent section in `forceExpanded.sections`, type not in `forceExpanded.types` (only used for descendant-only matches).
- Descendant-only match on an object type → type appears with `visibleChildren` containing the matching field names, type in `forceExpanded.types`.
- Descendant-only match on an input type → analogous, on input fields.
- Descendant-only match on an enum type → analogous, on enum values.
- Field match in `Query` root → field present in `queryFields`, section in `forceExpanded.sections`. `Query` itself is not enumerated as a regular type (preserve existing exclusion of root types from `objectTypes`).
- Case-insensitive: query `"user"` matches `"User"`, `"createUser"`, `"UserInput"`.
- Multi-section match → all relevant sections present in `forceExpanded.sections`.
- No matches anywhere → all section lists empty, `hasAnyMatch: false`.

No React tests for `SchemaTree` are required for v1 — the filter helper is where the logic lives. If a regression surfaces in rendering, add a focused `@testing-library/react` test then.

---

## Out of scope (future)

- Keyboard navigation through matches (Enter / arrow keys to jump between results).
- Cmd/Ctrl+F to focus the search input.
- A match-count badge inside the input.
- Persisting the query across schema reloads.
