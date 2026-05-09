# CodeMirror Editors — Design Spec

Replace the four plain `<textarea>` editor surfaces with CodeMirror 6 instances behind a single reusable wrapper. Adds JSON / GraphQL syntax highlighting, line numbers, bracket matching, search inside the response body, an inline JSON validation indicator, a Format JSON button, and a per-panel line-wrap toggle.

## Scope

**In:** Body editor (HTTP requests), GraphQL Query editor, GraphQL Variables editor, Response body viewer.

**Out (keep as plain inputs):** URL bar, key/value rows (params, headers), auth fields, env var rows.

**Out (later):** XML / YAML language support; GraphQL prettier integration; response body folding; schema-aware GraphQL completion.

## Goals

- Each of the four surfaces gets:
  - Syntax highlighting (JSON or GraphQL).
  - Line numbers, bracket matching, history (undo/redo), `Cmd/Ctrl+F` search. (Search comes free with `basicSetup` so it works in every editor, not only the response viewer — the response is just the most useful place for it.)
  - Light/dark theme that matches the rest of the app and switches live.
- JSON editors get an inline validation indicator (gutter markers) and a `Format` button.
- Each panel gets a `Wrap` toggle.
- No change to data flow: the wrapper is controlled (`value` + `onChange`); existing stores and IPC are untouched.

## Stack

| Package | Use |
|---|---|
| `@uiw/react-codemirror` | React wrapper around CodeMirror 6. |
| `@codemirror/lang-json` | JSON syntax + `jsonParseLinter`. |
| `cm6-graphql` | GraphQL language. |
| `@codemirror/lint` | Linter framework that the JSON linter plugs into. |
| `@codemirror/search` | Search panel and `Cmd/Ctrl+F` keymap (also pulled in by `basicSetup`). |

No heavy peer-dep complications expected. CodeMirror 6 is already React 18+ compatible via the `@uiw` wrapper.

## Architecture

### Single reusable wrapper: `CodeEditor`

One component, four call sites. Differences are props:

```ts
interface CodeEditorProps {
  value: string;
  onChange?: (v: string) => void;     // omit ⇒ read-only
  language: 'json' | 'graphql' | 'text';
  wrap?: boolean;                     // default true
  className?: string;                 // for sizing
  placeholder?: string;
}
```

Internally `CodeEditor`:
1. Selects light/dark theme from `useThemeStore`.
2. Composes the extension array: `basicSetup`, language extension (`json()` / `graphql()` / nothing), JSON linter (when language is `json`), line-wrap extension (when `wrap`), the active theme.
3. Toggles read-only via `EditorView.editable.of(!readOnly)` + `EditorState.readOnly.of(readOnly)` (read-only when `onChange` is omitted).

### Toolbars live on the panels, not on `CodeEditor`

Format and Wrap buttons differ in semantics across surfaces:
- Format only meaningful for JSON.
- Wrap default differs (true everywhere; can be toggled per editor).

Keeping the toolbar in each panel keeps `CodeEditor` minimal and avoids prop bloat. Each panel owns its `wrap` state with `useState`.

### Per-surface plumbing

**`BodyPanel.tsx`** — when `body.type === 'none'` show the existing explainer. Otherwise:

```
[ Format (when json) ] [ ⤶ Wrap ]
<CodeEditor language={body.type === 'json' ? 'json' : 'text'}
            value={body.content}
            onChange={(v) => onChange({ type: body.type, content: v })}
            wrap={wrap} />
```

**`GraphqlPanel.tsx`** — two stacked editors, one shared Wrap toggle, one Format button on Variables only.

```
[ ⤶ Wrap ]
Query:     <CodeEditor language='graphql' value={query}     onChange={onQueryChange}     wrap={wrap} />
[ Format ]
Variables: <CodeEditor language='json'    value={variables} onChange={onVariablesChange} wrap={wrap} />
```

**`ResponseViewer.tsx`** — replace the `<pre>` body view with read-only `CodeEditor`. Existing `tryPrettyJson` still pretties JSON before handing it in, so users see formatted output immediately. Add Wrap toggle next to the existing Copy button.

```
status / time / size  [ ⤶ Wrap ] [ Copy ]
Body / Headers tabs
<CodeEditor language={isJson ? 'json' : 'text'} value={pretty || result.body} wrap={wrap} />
```

For binary responses we keep the current "Binary, N bytes" placeholder — no editor.

### Theme

`editorTheme.ts` exports two `EditorView.theme(...)` extensions (light, dark). Both reference our existing CSS variables so the editor inherits the app's tokens:

```ts
// shape only
const buildEditorTheme = (kind: 'light' | 'dark') =>
  EditorView.theme({
    '&':                          { backgroundColor: 'hsl(var(--background))', color: 'hsl(var(--foreground))', fontSize: '12px' },
    '.cm-gutters':                { backgroundColor: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: 'none' },
    '.cm-activeLine':             { backgroundColor: 'hsl(var(--accent))' },
    '.cm-activeLineGutter':       { backgroundColor: 'hsl(var(--accent))' },
    '.cm-cursor':                 { borderLeftColor: 'hsl(var(--foreground))' },
    '.cm-selectionBackground, ::selection':
                                  { backgroundColor: 'hsl(var(--accent))' },
    '.cm-tooltip':                { backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))' },
  }, { dark: kind === 'dark' });
```

The `dark: true/false` flag tells syntax-highlight tokens which contrast they're on. Token colors themselves come from CodeMirror's default highlight; we don't override them. Live theme switching is automatic — the `CodeEditor` re-renders when `theme` changes from `useThemeStore`.

### `jsonFormat.ts` utility

Pure function. Three unit tests.

```ts
type FormatResult = { ok: true; value: string } | { ok: false; message: string };

export const jsonFormat = (raw: string): FormatResult => {
  try { return { ok: true, value: JSON.stringify(JSON.parse(raw), null, 2) }; }
  catch (e) { return { ok: false, message: e instanceof Error ? e.message : String(e) }; }
};
```

Tests:
1. Pretty-prints valid JSON (`{"a":1}` → multi-line).
2. Preserves nested arrays/objects.
3. Returns `{ ok: false, message }` on invalid JSON.

The Format button calls this; on `ok: false` shows "Invalid JSON" tooltip for ~1.5s and leaves content untouched.

## File Structure

**Created:**

```
src/renderer/components/editor/
├── CodeEditor.tsx           NEW — wrapper
├── editorTheme.ts           NEW — light/dark themes
└── jsonFormat.ts            NEW — pure prettify util
src/test/
└── jsonFormat.test.ts       NEW — 3 unit tests
```

**Modified:**

- `package.json` — add the five runtime deps listed in Stack.
- `src/renderer/components/editor/BodyPanel.tsx` — replace textarea with `<CodeEditor>` + Format/Wrap toolbar.
- `src/renderer/components/editor/GraphqlPanel.tsx` — replace both textareas; one shared Wrap toggle; Format on Variables only.
- `src/renderer/components/ResponseViewer.tsx` — replace `<pre>` body view with read-only `<CodeEditor>`; add Wrap toggle to header row.

## Data Flow

Unchanged. Each editor is a controlled component:
- `value` from props (= `tab.draft.body.content` etc.)
- `onChange` propagates upward via the same callbacks the textareas used (`update(path, { body: { ...patch } })` etc.)
- No new state in `tabsStore`, `workspaceStore`, or any other store.
- `wrap` is local `useState` per panel — not persisted across sessions in v1. (Adding "remember wrap preference" later is a small follow-up; would live in a `uiStore`.)

## Error Handling

- **Invalid JSON in editor:** linter shows red gutter markers. Doesn't block typing. Doesn't block sending (sending was already validated downstream by `requestRunner`).
- **Format pressed on invalid JSON:** button briefly shows "Invalid JSON" feedback (~1.5s), content unchanged. No exceptions thrown.
- **Theme variable unavailable:** if `--background` etc. aren't defined for some reason, CodeMirror falls back to its default colors; not visually catastrophic.
- **Read-only editor receiving onChange events:** can't happen — when `onChange` is omitted, both `editable` and `readOnly` are set on the editor.

## Testing

- `jsonFormat` — 3 unit tests (valid / nested / invalid).
- `CodeEditor` — no unit tests. CodeMirror is a heavy DOM widget; testing its internals is the library's job. We verify by smoke-running each panel.
- Existing tests must stay green:
  - `BodyPanel`/`GraphqlPanel`/`ResponseViewer` aren't covered by direct tests today — the data flow is exercised through `tabsStore` tests, which are unaffected.
  - The `Sidebar.test.tsx` test mocks `useTabsStore` and doesn't render any of these panels, so it's untouched.

Final gates: `npx tsc --noEmit` clean, `npm test` green, `npm run lint` clean, renderer build succeeds.

## Implementation Phases

Each phase ends with green tests and a runnable app.

1. **Foundation** — install deps; create `editorTheme.ts`, `jsonFormat.ts` + tests, `CodeEditor.tsx` (no consumers yet).
2. **BodyPanel** — swap to `CodeEditor`, add Format + Wrap toolbar.
3. **GraphqlPanel** — swap both editors, shared Wrap toggle, Format on Variables.
4. **ResponseViewer** — read-only editor, Wrap toggle in header row.
5. **Boot verification** — smoke each surface, theme switching, search inside response, JSON validation marker, Format on bad JSON.

## Out of Scope (later)

- Wrap preference persistence (workspace setting).
- XML / YAML language support.
- GraphQL formatting (would need `prettier` + the GraphQL parser).
- Schema-aware GraphQL completion / introspection.
- Response body folding / collapse.
- Image / HTML / PDF render modes for response.
- Configurable font size / family.
- Vim / emacs keymaps.
