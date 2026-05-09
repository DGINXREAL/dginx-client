# Phase 8: Polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Note on numbering.** This is the spec's original Phase 9, renumbered to 8 (since the spec's Phase 7 "auth helpers" was absorbed into Phase 4 and Phase 8 GraphQL became Phase 7).

**Goal:** Round off the v1 experience: external file changes refresh the sidebar; React errors don't take down the app; Cmd/Ctrl+Enter sends and Cmd/Ctrl+S saves; users can copy the response body with one click.

**Architecture:**
- **File watcher.** `chokidar` in main watches the active workspace path and emits IPC events. Renderer subscribes and triggers a debounced `workspaceStore.refresh()`.
- **Error boundary.** A top-level React `ErrorBoundary` wraps `<App />`, displays a friendly fallback, and offers a Reload button.
- **Keyboard shortcuts.** A single `useGlobalKeybindings` hook in `App` listens for the canonical shortcuts and dispatches into `tabsStore` (send / save / close).
- **Response copy.** Tiny copy button on the response panel uses `navigator.clipboard.writeText`.

**Tech Stack:** Adds `chokidar` runtime dep. No other libraries.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

**Out of scope:**
- Save-response-to-file (would need a main-process dialog flow). Easy follow-up.
- Hover preview of resolved variables in URL bar.
- Visual diff of dirty fields, undo, redo.
- Body type expansions (form-urlencoded, form-data).
- Schema introspection / autocomplete.

---

## File Structure

**Created:**

```
src/
├── main/
│   └── workspaceWatcher.ts                   (NEW) chokidar-backed watcher
├── renderer/
│   ├── components/
│   │   └── ErrorBoundary.tsx                 (NEW) class-based React error boundary
│   └── lib/
│       └── useGlobalKeybindings.ts           (NEW) hook for Cmd/Ctrl+Enter, Cmd/Ctrl+S, Cmd/Ctrl+W
└── test/
    └── workspaceWatcher.test.ts              (NEW)
```

**Modified:**

- `package.json` — add `chokidar`.
- `src/main.ts` — start watcher when a workspace opens; stop on close.
- `src/main/ipc/workspace.ts` — start/stop watcher when `openByPath` / `forget` happens; emit IPC event on changes.
- `src/shared/api.ts` — `workspace.onChange(handler) → unsubscribe` event subscription.
- `src/preload.ts` — bridge `onChange` via `ipcRenderer.on`.
- `src/renderer/state/workspaceStore.ts` — subscribe to `onChange` in `init` (and unsubscribe in `forget`); call `refresh` on each event with a 300ms debounce.
- `src/renderer/App.tsx` — wrap content in `<ErrorBoundary>`; install `useGlobalKeybindings`.
- `src/renderer/components/ResponseViewer.tsx` — Copy button on success view.

---

## Design Notes

**Why a single workspace-level watcher.** Watching every project + folder gets noisy; chokidar can watch a single root recursively. We start one watcher per active workspace, stop it when the user opens a different workspace or closes the app. The renderer doesn't care about file granularity — it just calls `refresh()` and lets the scanner rebuild the tree.

**Why debounce in the renderer, not main.** Disk events are bursty (saving a single file fires multiple events). Debouncing in main means the renderer can still receive bursts; debouncing in the renderer is one debounce per workspace. We chose 300ms — short enough to feel reactive, long enough to coalesce a typical write burst.

**Suppression of self-writes.** When we save a `.req.json` file ourselves, chokidar will fire. The debounced refresh just re-reads the same state from disk — harmless. We deliberately don't add a suppress-list optimization; refresh is cheap (a directory walk + small file reads), and a tiny window of "the tree just rendered the version we just wrote" is fine. If/when this becomes a performance issue, we'll revisit.

**Error boundary scope.** A single boundary at the app root. It catches anything in the renderer, shows a generic "Something went wrong" panel with the error message and a Reload button. Anything more granular (per-pane boundaries) is overkill for v1 — and the tradeoff (less granular recovery) is worth the simplicity.

**Keyboard shortcuts and focus.** We use `keydown` on `document`. We do NOT preventDefault unless we're handling the event — that way a textarea's Cmd/Ctrl+S still triggers ours (browser default for Save would otherwise download the page). For Send (Cmd/Ctrl+Enter), the shortcut works from inside any input/textarea — that's the Postman convention.

---

### Task 1: File watcher (main + IPC)

**Files:**
- Modify: `package.json` — add `chokidar`.
- Create: `src/main/workspaceWatcher.ts`
- Create: `src/test/workspaceWatcher.test.ts`
- Modify: `src/main/ipc/workspace.ts` — start/stop on open/forget; broadcast event.
- Modify: `src/shared/api.ts` — add `workspace.onChange` subscription.
- Modify: `src/preload.ts` — bridge.

- [ ] **Step 1: Install chokidar**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm install chokidar
```

- [ ] **Step 2: Write failing test `src/test/workspaceWatcher.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('workspaceWatcher', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-watch-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('emits changes when a file is added under the watched path', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handler = vi.fn();
    await startWatcher(dir, handler);

    // Give chokidar a moment to settle
    await sleep(120);
    writeFileSync(join(dir, 'new-file.txt'), 'hi');
    await sleep(200);

    expect(handler).toHaveBeenCalled();
    await stopWatcher();
  });

  it('stopWatcher() prevents further events', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handler = vi.fn();
    await startWatcher(dir, handler);
    await sleep(120);

    await stopWatcher();
    handler.mockClear();
    writeFileSync(join(dir, 'x.txt'), 'hi');
    await sleep(200);
    expect(handler).not.toHaveBeenCalled();
  });

  it('startWatcher replaces a previously-running watcher', async () => {
    const { startWatcher, stopWatcher } = await import('@/main/workspaceWatcher');
    const handlerA = vi.fn();
    const handlerB = vi.fn();
    await startWatcher(dir, handlerA);
    await sleep(120);

    await startWatcher(dir, handlerB);
    await sleep(120);
    handlerA.mockClear();
    handlerB.mockClear();

    writeFileSync(join(dir, 'x.txt'), 'hi');
    await sleep(200);
    expect(handlerB).toHaveBeenCalled();
    expect(handlerA).not.toHaveBeenCalled();
    await stopWatcher();
  });
});
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspaceWatcher
```

- [ ] **Step 4: Implement `src/main/workspaceWatcher.ts`**

```ts
import chokidar, { type FSWatcher } from 'chokidar';

let current: FSWatcher | null = null;

export type ChangeKind = 'add' | 'addDir' | 'change' | 'unlink' | 'unlinkDir';

export const startWatcher = async (
  workspacePath: string,
  onChange: (kind: ChangeKind, path: string) => void,
): Promise<void> => {
  if (current) await current.close();
  current = chokidar.watch(workspacePath, {
    ignoreInitial: true,
    ignored: ['**/.git/**', '**/.DS_Store', '**/node_modules/**'],
  });
  current.on('add', (p) => onChange('add', p));
  current.on('addDir', (p) => onChange('addDir', p));
  current.on('change', (p) => onChange('change', p));
  current.on('unlink', (p) => onChange('unlink', p));
  current.on('unlinkDir', (p) => onChange('unlinkDir', p));
  // chokidar.watch resolves immediately; we wait briefly to ensure
  // the initial scan completes for tests / consistency.
  await new Promise<void>((resolve) => {
    if (!current) { resolve(); return; }
    current.once('ready', () => resolve());
  });
};

export const stopWatcher = async (): Promise<void> => {
  if (!current) return;
  await current.close();
  current = null;
};
```

- [ ] **Step 5: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspaceWatcher
```

Expected: 3 passed.

- [ ] **Step 6: Wire watcher into IPC**

Read `src/main/ipc/workspace.ts`. Add imports near the top:

```ts
import { BrowserWindow } from 'electron';
import { startWatcher, stopWatcher } from '@/main/workspaceWatcher';
```

Add a helper near the top of the file (above `registerWorkspaceHandlers`):

```ts
const broadcastChange = () => {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('workspace.changed');
  }
};
```

In the `pickAndOpen` and `openByPath` flows, after a successful `scanWorkspace`, start the watcher. Replace the existing `openByPath` function with this version (keeping its signature):

```ts
const openByPath = async (path: string): Promise<OpenWorkspaceResult> => {
  try {
    const ws = await scanWorkspace(path);
    await settings().update({ workspacePath: path });
    await startWatcher(path, () => broadcastChange());
    return { ok: true, workspace: ws };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/workspace\.json/.test(message)) return { ok: false, kind: 'invalid', message };
    if (/ENOENT/.test(message)) return { ok: false, kind: 'not-found', message };
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'invalid', message };
  }
};
```

Update `forget` to stop the watcher. Inside `registerWorkspaceHandlers`, replace the existing `workspace.forget` handler:

```ts
ipcMain.handle('workspace.forget', async (): Promise<void> => {
  await stopWatcher();
  const s = settings();
  const cur = await s.read();
  delete cur.workspacePath;
  await s.write(cur);
});
```

- [ ] **Step 7: Add `onChange` subscription to api / preload**

Update `src/shared/api.ts`. Inside the `workspace` namespace, add:

```ts
onChange: (handler: () => void) => () => void; // returns unsubscribe
```

Update `src/preload.ts`. Inside the `workspace` block:

```ts
onChange: (handler) => {
  const wrapped = () => handler();
  ipcRenderer.on('workspace.changed', wrapped);
  return () => ipcRenderer.removeListener('workspace.changed', wrapped);
},
```

- [ ] **Step 8: Subscribe in `workspaceStore`**

Read `src/renderer/state/workspaceStore.ts`. Add a debounced refresh and subscribe in `init`:

Near the top of the file, define a debouncer:

```ts
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleRefresh = () => {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void useWorkspaceStore.getState().refresh();
  }, 300);
};

let unsubscribe: (() => void) | null = null;
```

Update `init` so that, after a successful workspace load, it subscribes to api.workspace.onChange:

```ts
init: async () => {
  set({ status: 'loading', error: null });
  const saved = await api.workspace.getSavedPath();
  if (!saved) {
    set({ status: 'idle', workspace: null });
    return;
  }
  const result = await api.workspace.openByPath(saved);
  if (result.ok) {
    set({ status: 'loaded', workspace: result.workspace, error: null });
    if (unsubscribe) unsubscribe();
    unsubscribe = api.workspace.onChange(scheduleRefresh);
  } else {
    set({ status: 'error', workspace: null, error: result });
  }
},
```

Same for the success branch of `pickAndOpen`:

```ts
if (result.ok) {
  set({ status: 'loaded', workspace: result.workspace, error: null });
  if (unsubscribe) unsubscribe();
  unsubscribe = api.workspace.onChange(scheduleRefresh);
  return;
}
```

`forget`:

```ts
forget: async () => {
  await api.workspace.forget();
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  set({ status: 'idle', workspace: null, error: null });
},
```

- [ ] **Step 9: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors. The workspaceStore tests need `api.workspace.onChange` mocked. If they fail, update the test file's API mocks to include `onChange: vi.fn(() => () => undefined)` in the workspace namespace.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json src/main/workspaceWatcher.ts src/test/workspaceWatcher.test.ts src/main/ipc/workspace.ts src/shared/api.ts src/preload.ts src/renderer/state/workspaceStore.ts src/test/workspaceStore.test.ts
git commit -m "feat: chokidar-backed workspace watcher with debounced renderer refresh"
```

---

### Task 2: Error boundary

**Files:** Create `src/renderer/components/ErrorBoundary.tsx`; modify `src/renderer/App.tsx`.

- [ ] **Step 1: Create `src/renderer/components/ErrorBoundary.tsx`**

```tsx
import { Component, type ReactNode } from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';

interface Props { children: ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('Renderer error caught by ErrorBoundary:', error, info);
  }

  reload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center bg-background p-8">
          <div className="w-full max-w-md rounded-lg border border-rose-500/40 bg-background p-6">
            <div className="mb-3 flex items-center gap-2 text-rose-500">
              <AlertOctagon className="h-5 w-5" />
              <h2 className="text-base font-semibold">Something went wrong</h2>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              The app hit an unexpected error. Reload to recover. If this keeps happening, the
              error message below may help locate the cause.
            </p>
            <pre className="mb-4 max-h-48 overflow-auto rounded bg-muted p-2 font-mono text-xs">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={this.reload}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
```

- [ ] **Step 2: Wrap `<App />` in `<ErrorBoundary>` in `src/renderer/App.tsx`**

Read the file. Add `import { ErrorBoundary } from './components/ErrorBoundary';`. Wrap the existing return JSX in `<ErrorBoundary>`. The function structure becomes:

```tsx
export function App() {
  // ... existing hooks ...
  return (
    <ErrorBoundary>
      {/* existing conditional return content */}
    </ErrorBoundary>
  );
}
```

The cleanest way: extract the existing conditional logic into a helper or just wrap the JSX inline. Since the function has several `if` returns, restructure to a single return:

```tsx
import { useEffect } from 'react';
import { useThemeStore } from './state/themeStore';
import { useWorkspaceStore } from './state/workspaceStore';
import { AppShell } from './components/AppShell';
import { WorkspacePicker } from './components/WorkspacePicker';
import { ErrorBoundary } from './components/ErrorBoundary';

export function App() {
  const initTheme = useThemeStore((s) => s.init);
  const initWorkspace = useWorkspaceStore((s) => s.init);
  const status = useWorkspaceStore((s) => s.status);

  useEffect(() => initTheme(), [initTheme]);
  useEffect(() => { void initWorkspace(); }, [initWorkspace]);

  return (
    <ErrorBoundary>
      {(status === 'idle' || status === 'error') && <WorkspacePicker />}
      {status === 'loading' && (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Loading workspace…
        </div>
      )}
      {status === 'loaded' && <AppShell />}
    </ErrorBoundary>
  );
}
```

- [ ] **Step 3: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

If the App test now wraps in ErrorBoundary and tests fail because of import resolution or DOM differences, adjust as needed.

- [ ] **Step 4: Commit**

```bash
git add src/renderer/components/ErrorBoundary.tsx src/renderer/App.tsx
git commit -m "feat: top-level ErrorBoundary with friendly fallback + Reload"
```

---

### Task 3: Keyboard shortcuts

**Files:** Create `src/renderer/lib/useGlobalKeybindings.ts`; modify `src/renderer/App.tsx`.

Shortcuts:
- `Cmd/Ctrl + Enter` — send active tab
- `Cmd/Ctrl + S` — save active tab (force, bypassing debounce)
- `Cmd/Ctrl + W` — close active tab

- [ ] **Step 1: Create `src/renderer/lib/useGlobalKeybindings.ts`**

```ts
import { useEffect } from 'react';
import { useTabsStore } from '@/renderer/state/tabsStore';

const isModifier = (e: KeyboardEvent): boolean => e.metaKey || e.ctrlKey;

export function useGlobalKeybindings(): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isModifier(e)) return;
      const state = useTabsStore.getState();
      const path = state.activePath;
      if (!path) return;

      // Cmd/Ctrl+Enter — Send
      if (e.key === 'Enter') {
        e.preventDefault();
        void state.send(path);
        return;
      }
      // Cmd/Ctrl+S — Save
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void state.save(path);
        return;
      }
      // Cmd/Ctrl+W — Close active tab
      if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        state.close(path);
        return;
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
}
```

- [ ] **Step 2: Install in `src/renderer/App.tsx`**

Read the file. Add the import and call the hook before the render:

```tsx
import { useGlobalKeybindings } from './lib/useGlobalKeybindings';

export function App() {
  // ... existing hooks ...
  useGlobalKeybindings();
  return (
    <ErrorBoundary>
      {/* ... */}
    </ErrorBoundary>
  );
}
```

- [ ] **Step 3: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

- [ ] **Step 4: Commit**

```bash
git add src/renderer/lib/useGlobalKeybindings.ts src/renderer/App.tsx
git commit -m "feat: global keybindings — Cmd/Ctrl+Enter (send), +S (save), +W (close tab)"
```

---

### Task 4: Response copy button

**Files:** Modify `src/renderer/components/ResponseViewer.tsx`.

- [ ] **Step 1: Add a Copy button to the success-view header**

Read the file. In `SuccessView`, add a useState for the "copied" feedback and render a small Copy button on the right of the header row.

Replace the `SuccessView` function:

```tsx
function SuccessView({ result }: { result: Extract<RunResult, { ok: true }> }) {
  const [view, setView] = useState<View>('body');
  const [copied, setCopied] = useState(false);
  const { pretty, isJson } = tryPrettyJson(result.body);

  const handleCopy = async () => {
    const text = view === 'body' && isJson ? pretty : result.body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access may be blocked; fail silently.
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
          onClick={() => void handleCopy()}
          aria-label="Copy response body"
          className="ml-auto inline-flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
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
      <div className="flex-1 overflow-auto p-3">
        {view === 'body' && (
          result.isBinary
            ? <div className="text-xs text-muted-foreground">Binary response — {formatSize(result.sizeBytes)}.</div>
            : <pre className="whitespace-pre-wrap break-all font-mono text-xs">{isJson ? pretty : result.body}</pre>
        )}
        {view === 'headers' && <HeaderList headers={result.headers} />}
      </div>
    </div>
  );
}
```

Also update the imports at the top of the file to include `Copy` and `Check`:

```ts
import { CheckCircle2, AlertCircle, Loader2, Copy, Check } from 'lucide-react';
```

- [ ] **Step 2: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/ResponseViewer.tsx
git commit -m "feat: Copy button on response viewer (copies pretty JSON when applicable)"
```

---

### Task 5: Boot verification

**Files:** none.

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Manual checklist**

1. **File watcher.** Open the workspace folder in Finder/Explorer. Add a file (e.g. `manual-test.req.json` with valid content) directly. Within ~300ms, the sidebar should refresh and show it. Delete it externally — sidebar updates again.
2. **Keyboard — Send.** Open a request with a valid URL. Press `Cmd/Ctrl + Enter`. Request fires.
3. **Keyboard — Save.** Edit a request. Press `Cmd/Ctrl + S` immediately. Dirty dot disappears (saved).
4. **Keyboard — Close tab.** Open a request. Press `Cmd/Ctrl + W`. Tab closes.
5. **Response Copy.** Send a request with a body. Click Copy in the response panel header. Paste somewhere — the body (pretty-printed if JSON) is in the clipboard. Button briefly shows "Copied" then reverts.
6. **Error boundary.** Hard one to trigger naturally. Skip unless you can produce an error in the renderer; otherwise consider this verified by inspection (the boundary is wrapped at the top).
7. **Confirm previous phases still work.** Quick run-through: open a request, send, switch envs, create a folder.

If anything fails, capture the error.

- [ ] **Step 3: Commit any fixes.**

---

## Definition of Done for Phase 8

- External file changes refresh the sidebar within ~300 ms.
- React errors don't take down the app — boundary shows a fallback with Reload.
- Cmd/Ctrl+Enter sends, +S saves, +W closes the active tab.
- Response panel has a Copy button that pulls pretty JSON when applicable.
- All tests pass.
- `npx tsc --noEmit` and `npm run lint` pass.

## v1 Done

After Phase 8 the spec's v1 scope is complete:
- HTTP and GraphQL requests
- Projects + folders + requests + environments
- Variable resolution
- Auth helpers (Bearer, Basic, API key)
- Save/restore last response
- File-based storage that plays well with git

## Possible Next (v1.5+)

- OAuth 2.0
- Encrypted secrets / OS keychain
- Request history log
- Pre-/post-request scripting
- Import from Postman / Insomnia / Bruno
- Sharing/sync (file-based already makes git sharing trivial)
- Schema introspection / autocomplete (CodeMirror language pack)
- form-urlencoded / form-data bodies
- Save response to file
- Tab reordering, drag and drop, keyboard-driven tab switching
