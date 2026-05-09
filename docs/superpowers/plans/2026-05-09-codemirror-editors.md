# CodeMirror Editors — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the four `<textarea>` editor surfaces (HTTP body, GraphQL query, GraphQL variables, response body) with CodeMirror 6 instances behind a single reusable wrapper. Adds JSON / GraphQL syntax highlighting, line numbers, search inside any editor, an inline JSON validation indicator, a `Format` JSON button, and a per-panel wrap toggle. Light/dark theme matches the rest of the app and switches live.

**Architecture:** A `<CodeEditor>` wrapper around `@uiw/react-codemirror` composes the right extension set per call site (language, linter, wrap, theme). A small `editorTheme.ts` builds light + dark `EditorView.theme` extensions from the existing CSS variables. Each panel keeps its current props/data flow; only the inner widget changes. A pure `jsonFormat` utility powers the Format button.

**Tech Stack:** React 19 · CodeMirror 6 via `@uiw/react-codemirror` · `@codemirror/lang-json` (with `jsonParseLinter`) · `cm6-graphql` · `@codemirror/lint` · `@codemirror/search` (pulled in by `basicSetup`).

**Spec reference:** `docs/superpowers/specs/2026-05-09-codemirror-editors-design.md`

---

## File Structure

**Created:**

```
src/renderer/components/editor/
├── CodeEditor.tsx              (NEW) wrapper — props: value/onChange/language/wrap/className/placeholder
├── editorTheme.ts              (NEW) light + dark EditorView.theme extensions
└── jsonFormat.ts               (NEW) pure prettify util
src/test/
└── jsonFormat.test.ts          (NEW) 3 unit tests
```

**Modified:**

- `package.json` — five new runtime deps.
- `src/renderer/components/editor/BodyPanel.tsx` — swap `<textarea>` for `<CodeEditor>` + Format/Wrap toolbar.
- `src/renderer/components/editor/GraphqlPanel.tsx` — swap both `<textarea>` for `<CodeEditor>`; one shared Wrap toggle; Format button on Variables only.
- `src/renderer/components/ResponseViewer.tsx` — swap `<pre>` body view for read-only `<CodeEditor>`; Wrap toggle in the header row.

No store/state/IPC changes. All edits are in the renderer's editor layer.

---

### Task 1: Foundation — deps, theme, util, wrapper

**Files:**
- Modify: `package.json`
- Create: `src/renderer/components/editor/editorTheme.ts`
- Create: `src/renderer/components/editor/jsonFormat.ts`
- Create: `src/test/jsonFormat.test.ts`
- Create: `src/renderer/components/editor/CodeEditor.tsx`

This task installs the deps, writes the pure prettify util with tests, builds the theme module, and creates the wrapper. No call sites use it yet — that's tasks 2–4.

- [ ] **Step 1: Install runtime deps**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient
npm install @uiw/react-codemirror @codemirror/lang-json @codemirror/lint cm6-graphql
```

If any install fails with a peer-dep error, install with `--legacy-peer-deps`. `@codemirror/search` and `@codemirror/state` come transitively via `@uiw/react-codemirror`.

Verify install:

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm ls @uiw/react-codemirror @codemirror/lang-json @codemirror/lint cm6-graphql 2>&1 | head -20
```

Expected: each package listed once at the top of the tree.

- [ ] **Step 2: Write failing test `src/test/jsonFormat.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { jsonFormat } from '@/renderer/components/editor/jsonFormat';

describe('jsonFormat', () => {
  it('pretty-prints valid JSON', () => {
    const r = jsonFormat('{"a":1,"b":2}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toBe('{\n  "a": 1,\n  "b": 2\n}');
  });

  it('preserves nested arrays and objects', () => {
    const r = jsonFormat('{"x":[1,2,{"y":"z"}]}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toContain('"x": [');
    expect(r.value).toContain('"y": "z"');
  });

  it('returns ok:false with message on invalid JSON', () => {
    const r = jsonFormat('not json');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(typeof r.message).toBe('string');
    expect(r.message.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- jsonFormat
```

Expected: FAIL — module not found.

- [ ] **Step 4: Implement `src/renderer/components/editor/jsonFormat.ts`**

```ts
export type FormatResult =
  | { ok: true; value: string }
  | { ok: false; message: string };

export const jsonFormat = (raw: string): FormatResult => {
  try {
    return { ok: true, value: JSON.stringify(JSON.parse(raw), null, 2) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, message };
  }
};
```

- [ ] **Step 5: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- jsonFormat
```

Expected: 3 passed.

- [ ] **Step 6: Create `src/renderer/components/editor/editorTheme.ts`**

```ts
import { EditorView } from '@codemirror/view';

const themeBase = (kind: 'light' | 'dark') =>
  EditorView.theme(
    {
      '&': {
        backgroundColor: 'hsl(var(--background))',
        color: 'hsl(var(--foreground))',
        fontSize: '12px',
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      },
      '.cm-gutters': {
        backgroundColor: 'hsl(var(--muted))',
        color: 'hsl(var(--muted-foreground))',
        border: 'none',
      },
      '.cm-activeLine': {
        backgroundColor: 'hsl(var(--accent) / 0.4)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'hsl(var(--accent) / 0.4)',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'hsl(var(--foreground))',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: 'hsl(var(--accent))',
      },
      '.cm-tooltip': {
        backgroundColor: 'hsl(var(--background))',
        border: '1px solid hsl(var(--border))',
        color: 'hsl(var(--foreground))',
      },
      '.cm-panels': {
        backgroundColor: 'hsl(var(--muted))',
        color: 'hsl(var(--foreground))',
      },
      '.cm-panel input, .cm-panel button': {
        backgroundColor: 'hsl(var(--background))',
        color: 'hsl(var(--foreground))',
        border: '1px solid hsl(var(--border))',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 4px',
      },
    },
    { dark: kind === 'dark' },
  );

export const editorThemeLight = themeBase('light');
export const editorThemeDark = themeBase('dark');
```

- [ ] **Step 7: Create `src/renderer/components/editor/CodeEditor.tsx`**

```tsx
import { useEffect, useMemo, useState } from 'react';
import CodeMirrorReact from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { graphql } from 'cm6-graphql';
import { linter } from '@codemirror/lint';
import { useThemeStore } from '@/renderer/state/themeStore';
import { cn } from '@/renderer/lib/cn';
import { editorThemeDark, editorThemeLight } from './editorTheme';

export type CodeEditorLanguage = 'json' | 'graphql' | 'text';

interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: CodeEditorLanguage;
  wrap?: boolean;
  className?: string;
  placeholder?: string;
}

const useIsDark = (): boolean => {
  const theme = useThemeStore((s) => s.theme);
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return theme === 'dark' || (theme === 'system' && systemDark);
};

export function CodeEditor({ value, onChange, language, wrap = true, className, placeholder }: Props) {
  const isDark = useIsDark();
  const readOnly = onChange === undefined;

  const extensions = useMemo(() => {
    const exts = [];
    if (language === 'json') {
      exts.push(json());
      exts.push(linter(jsonParseLinter()));
    } else if (language === 'graphql') {
      exts.push(graphql());
    }
    if (wrap) exts.push(EditorView.lineWrapping);
    return exts;
  }, [language, wrap]);

  return (
    <CodeMirrorReact
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      theme={isDark ? editorThemeDark : editorThemeLight}
      extensions={extensions}
      placeholder={placeholder}
      className={cn('h-full overflow-hidden rounded-md border border-border', className)}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        bracketMatching: true,
        foldGutter: false,
        autocompletion: false,
        searchKeymap: true,
        history: true,
      }}
    />
  );
}
```

- [ ] **Step 8: Verify compile + lint + tests still green**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5 && npm run lint 2>&1 | tail -5
```

Expected: 0 tsc errors. All previous tests + 3 new = 142 passing. Lint clean (warnings carry over from earlier; no new errors).

- [ ] **Step 9: Commit**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient
git add package.json package-lock.json \
  src/renderer/components/editor/jsonFormat.ts \
  src/renderer/components/editor/editorTheme.ts \
  src/renderer/components/editor/CodeEditor.tsx \
  src/test/jsonFormat.test.ts
git commit -m "feat: CodeEditor wrapper, editorTheme, jsonFormat util + tests"
```

---

### Task 2: BodyPanel uses CodeEditor

**Files:**
- Modify: `src/renderer/components/editor/BodyPanel.tsx`

The panel keeps its existing `value: Body` / `onChange: (b: Body) => void` props. Inside, replace the `<textarea>` with `<CodeEditor>`, add a small toolbar row with Format (JSON only) and Wrap toggle.

- [ ] **Step 1: Replace the file with**

```tsx
import { useState } from 'react';
import { Wand2, WrapText } from 'lucide-react';
import type { Body } from '@/shared/types';
import { CodeEditor } from './CodeEditor';
import { jsonFormat } from './jsonFormat';
import { cn } from '@/renderer/lib/cn';

interface Props {
  value: Body;
  onChange: (b: Body) => void;
}

const TYPES: Array<{ key: Body['type']; label: string }> = [
  { key: 'none', label: 'None' },
  { key: 'json', label: 'JSON' },
  { key: 'text', label: 'Text' },
];

export function BodyPanel({ value, onChange }: Props) {
  const [wrap, setWrap] = useState(true);
  const [formatError, setFormatError] = useState<string | null>(null);

  const setType = (t: Body['type']) => {
    if (t === value.type) return;
    if (t === 'none') onChange({ type: 'none' });
    else onChange({ type: t, content: value.type === 'none' ? '' : value.content });
  };

  const handleFormat = () => {
    if (value.type !== 'json') return;
    const r = jsonFormat(value.content);
    if (r.ok) {
      onChange({ type: 'json', content: r.value });
      setFormatError(null);
    } else {
      setFormatError('Invalid JSON');
      setTimeout(() => setFormatError(null), 1500);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={cn(
              'rounded-md border border-border px-3 py-1.5 text-xs',
              value.type === t.key && 'bg-accent',
            )}
          >
            {t.label}
          </button>
        ))}
        {value.type !== 'none' && (
          <div className="ml-auto flex items-center gap-1">
            {value.type === 'json' && (
              <button
                type="button"
                onClick={handleFormat}
                aria-label="Format JSON"
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Wand2 className="h-3 w-3" />
                <span>{formatError ?? 'Format'}</span>
              </button>
            )}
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
        )}
      </div>
      {value.type !== 'none' && (
        <div className="flex-1 min-h-0">
          <CodeEditor
            value={value.content}
            onChange={(v) => onChange({ type: value.type, content: v })}
            language={value.type === 'json' ? 'json' : 'text'}
            wrap={wrap}
            placeholder={value.type === 'json' ? '{ "key": "value" }' : 'Plain text body'}
          />
        </div>
      )}
      {value.type === 'none' && (
        <div className="text-xs text-muted-foreground">This request has no body.</div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors. 142 tests pass.

- [ ] **Step 3: Renderer build sanity**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

Expected: build succeeds. Bundle size will grow noticeably (CodeMirror is ~150 KB gzipped) — that's expected.

- [ ] **Step 4: Commit**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient
git add src/renderer/components/editor/BodyPanel.tsx
git commit -m "feat: BodyPanel uses CodeEditor with Format + Wrap toolbar"
```

---

### Task 3: GraphqlPanel uses CodeEditor (twice)

**Files:**
- Modify: `src/renderer/components/editor/GraphqlPanel.tsx`

Two stacked editors share one Wrap toggle. Format button only on Variables (it's the JSON one).

- [ ] **Step 1: Replace the file with**

```tsx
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
```

- [ ] **Step 2: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors, all tests pass.

- [ ] **Step 3: Commit**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient
git add src/renderer/components/editor/GraphqlPanel.tsx
git commit -m "feat: GraphqlPanel uses CodeEditor for query and variables"
```

---

### Task 4: ResponseViewer uses read-only CodeEditor

**Files:**
- Modify: `src/renderer/components/ResponseViewer.tsx`

Replace the `<pre>` body view with a read-only `<CodeEditor>`. Add a Wrap toggle to the header row, next to the existing Copy button. Pre-pretty stays — the editor sees the formatted JSON when applicable.

- [ ] **Step 1: Replace the file with**

```tsx
import { useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, Copy, Check, WrapText } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Header, RunResult } from '@/shared/types';
import { cn } from '@/renderer/lib/cn';
import { CodeEditor } from './editor/CodeEditor';

type View = 'body' | 'headers';

const colorForStatus = (status: number): string => {
  if (status >= 200 && status < 300) return 'text-emerald-500';
  if (status >= 300 && status < 400) return 'text-sky-500';
  if (status >= 400 && status < 500) return 'text-amber-500';
  if (status >= 500) return 'text-rose-500';
  return 'text-muted-foreground';
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const tryPrettyJson = (raw: string): { pretty: string; isJson: boolean } => {
  try {
    return { pretty: JSON.stringify(JSON.parse(raw), null, 2), isJson: true };
  } catch {
    return { pretty: raw, isJson: false };
  }
};

function HeaderList({ headers }: { headers: Header[] }) {
  if (headers.length === 0) return <div className="text-xs text-muted-foreground">No headers.</div>;
  return (
    <div className="space-y-0.5 font-mono text-xs">
      {headers.map((h, i) => (
        <div key={i} className="flex gap-2">
          <span className="shrink-0 font-semibold">{h.name}:</span>
          <span className="break-all">{h.value}</span>
        </div>
      ))}
    </div>
  );
}

function SuccessView({ result }: { result: Extract<RunResult, { ok: true }> }) {
  const [view, setView] = useState<View>('body');
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(true);
  const { pretty, isJson } = tryPrettyJson(result.body);

  const handleCopy = async () => {
    const text = view === 'body' && isJson ? pretty : result.body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked; fail silently.
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-xs">
        <CheckCircle2 className={`h-3.5 w-3.5 ${colorForStatus(result.status)}`} />
        <span className={`font-mono font-semibold ${colorForStatus(result.status)}`}>
          {result.status} {result.statusText}
        </span>
        <span className="text-muted-foreground">{result.timeMs} ms</span>
        <span className="text-muted-foreground">{formatSize(result.sizeBytes)}</span>
        <button
          type="button"
          onClick={() => setWrap((v) => !v)}
          aria-label="Toggle line wrap"
          title={wrap ? 'Wrap: on' : 'Wrap: off'}
          className={cn(
            'ml-auto inline-flex items-center gap-1 rounded px-2 py-0.5',
            wrap ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <WrapText className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy response body"
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div className="flex shrink-0 gap-1 border-b border-border px-3">
        {(['body', 'headers'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={cn(
              'border-b-2 px-3 py-1.5 text-xs',
              view === v ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0">
        {view === 'body' && (
          result.isBinary
            ? <div className="p-3 text-xs text-muted-foreground">Binary response — {formatSize(result.sizeBytes)}.</div>
            : <CodeEditor
                value={isJson ? pretty : result.body}
                language={isJson ? 'json' : 'text'}
                wrap={wrap}
              />
        )}
        {view === 'headers' && (
          <div className="overflow-auto p-3">
            <HeaderList headers={result.headers} />
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorView({ result }: { result: Extract<RunResult, { ok: false }> }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-xs">
        <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
        <span className="font-mono font-semibold text-rose-500">{result.kind}</span>
      </div>
      <div className="flex-1 overflow-auto p-3 font-mono text-xs">
        {result.message}
      </div>
    </div>
  );
}

export function ResponseViewer() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const tab = activePath ? tabs.find((t) => t.path === activePath) ?? null : null;

  if (!tab) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        Open a request to see its response.
      </div>
    );
  }

  if (tab.sending) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Sending…
      </div>
    );
  }

  if (!tab.response) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        No response yet — click Send.
      </div>
    );
  }

  return tab.response.ok
    ? <SuccessView result={tab.response} />
    : <ErrorView result={tab.response} />;
}
```

- [ ] **Step 2: Verify everything**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5 && npm run lint 2>&1 | tail -5
```

Expected: 0 errors, all tests pass, lint clean.

- [ ] **Step 3: Renderer build**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

- [ ] **Step 4: Commit**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient
git add src/renderer/components/ResponseViewer.tsx
git commit -m "feat: ResponseViewer uses read-only CodeEditor with Wrap toggle"
```

---

### Task 5: Boot verification

**Files:** none (manual).

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Manual checklist**

Use any existing HTTP request and any GraphQL request. If you don't have them: create a quick `https://httpbin.org/get` GET and a `https://countries.trevorblades.com/` GraphQL.

1. **HTTP body — JSON.** Open an HTTP request, switch to Body tab, choose JSON. Type `{"a":1,"b":[1,2,3]}` — JSON tokens get colored, bracket matching works. Click Format — content reformats. Toggle Wrap — long lines stop wrapping (paste a long string to confirm). `Cmd/Ctrl+F` opens search panel inside the editor.
2. **HTTP body — invalid JSON.** Type `{ broken`. A red gutter marker appears. Click Format — button briefly says "Invalid JSON", content unchanged.
3. **HTTP body — text.** Switch body type to Text. Plain monospace, no language tokens, no linter. Wrap toggle works.
4. **GraphQL Query.** Open a GraphQL request, GraphQL tab. Query has GraphQL highlighting (keywords, strings, identifiers). No Format button (correct — only Variables has one).
5. **GraphQL Variables.** Edit Variables to `{"a":1}` — JSON highlighting + linter active. Format button works. Wrap toggle (the panel-level one) flips both editors.
6. **Response — JSON body.** Send a request that returns JSON. Body view shows highlighted JSON with line numbers. `Cmd/Ctrl+F` opens search inside the response. Wrap toggle works. Copy still works.
7. **Response — non-JSON body.** Hit any text endpoint (or `https://example.com/`). Body shows plain text in the editor. No JSON tokens.
8. **Theme switching.** Toggle the app theme via the header. The editors swap light↔dark live, no reload, gutters and selection colors follow.
9. **Persistence sanity.** Edit a body, wait for auto-save, restart the app, reopen — content is intact.
10. **Open a previously-saved request.** Editors fill with the saved content. No flicker, no lost cursor (the editor is uncontrolled-by-CM, value comes from props each render).

If any step fails, capture the error.

- [ ] **Step 3: Commit any fixes.**

If you needed to adjust during the smoke test, commit the changes with a descriptive message.

---

## Definition of Done

- All four editor surfaces use `<CodeEditor>` with their respective language settings.
- Format button works on the two JSON editors and surfaces "Invalid JSON" feedback when input doesn't parse.
- Wrap toggle works per panel (BodyPanel, GraphqlPanel — single shared, ResponseViewer — single shared).
- JSON validation gutter markers appear on bad JSON.
- `Cmd/Ctrl+F` opens search inside each editor.
- Theme switches live; both light and dark look readable.
- All tests pass: previous (139) + jsonFormat (3) = 142+ total.
- `npx tsc --noEmit` and `npm run lint` pass.
- Renderer build succeeds.
- All commits on `develop`.

## Out of Scope (already noted in spec)

- Wrap preference persistence (workspace setting).
- XML / YAML language support.
- GraphQL prettier integration.
- Schema-aware GraphQL completion / introspection.
- Response body folding / collapse, image/HTML/PDF render modes.
- Configurable font size / family.
- Vim / emacs keymaps.
