# Phase 4: Tabs & HTTP Request Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Click a request in the sidebar to open it as a tab. Edit URL, method, params, headers, auth, and body in a tabbed editor. Changes auto-save to disk after a 500ms debounce. Closing a dirty tab prompts to save or discard.

**Architecture:** Main gains a small request-file read/update layer. Renderer gains a `tabsStore` (Zustand) keyed by file path, plus an `editor/` component tree (URL bar, method picker, key/value rows, auth panel, body panel). Auto-save lives in `tabsStore`: every `update` schedules a debounced save, scoped per-tab. The active tab's draft is what the user sees; on save we replace the tab's `saved` snapshot and clear `dirty`.

**Tech Stack:** Same as Phase 3. New libraries: none.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

**Out of scope (this phase):**
- Sending the request — Phase 5.
- GraphQL editor (query + variables UI) — Phase 8.
- `form-urlencoded` and `form-data` body types — later. Body supports `none | json | text` for now.
- File watcher integration — later.

---

## File Structure

**Created:**

```
src/
├── main/
│   └── requestStore.ts                       (NEW) read/update full request files
├── renderer/
│   ├── components/
│   │   ├── TabBar.tsx                        (NEW)
│   │   ├── RequestEditor.tsx                 (NEW)
│   │   └── editor/                           (NEW dir)
│   │       ├── UrlBar.tsx
│   │       ├── MethodPicker.tsx
│   │       ├── KeyValueRows.tsx
│   │       ├── ParamsPanel.tsx
│   │       ├── HeadersPanel.tsx
│   │       ├── AuthPanel.tsx
│   │       └── BodyPanel.tsx
│   └── state/
│       └── tabsStore.ts                      (NEW)
└── test/
    ├── requestStore.test.ts                  (NEW)
    └── tabsStore.test.ts                     (NEW)
```

**Modified:**

- `src/shared/types.ts` — full `Request` shape, `KeyValue`, `Auth`, `Body`.
- `src/shared/api.ts` — add `requests.read` and `requests.update`.
- `src/preload.ts` — bridge those.
- `src/main/ipc/projectStore.ts` — add `requests.read` and `requests.update` handlers (sibling to existing `requests.create/rename/delete`).
- `src/renderer/components/Tree.tsx` — `RequestNode` triggers `tabsStore.open(path)` on click of the row body.
- `src/renderer/components/AppShell.tsx` — replace the "Request editor (placeholder)" pane with `<TabBar />` + `<RequestEditor />`.

---

## Design Notes

**Why a `requestStore` module separate from `projectStore`.** `projectStore` handles structural mutations (create/rename/delete files and folders). The tab editor reads and writes the *contents* of a single request file repeatedly. Keeping that loop in its own module avoids polluting `projectStore` with unrelated concerns and lets us evolve the on-disk Request schema without touching CRUD code.

**The Request type in memory vs on disk.** On disk a `*.req.json` file may have only the fields it had when it was created (e.g. `{ id, name, type, method, url }`). In memory we work with a fully-populated `Request` (every field has a default). The read pipeline coerces partial files to full Requests by filling defaults; writes serialize the in-memory shape verbatim. This means files grow new fields the first time they're saved after Phase 4 — that's expected, and it's git-trackable.

**Tab state shape.** Each open tab carries:
- `path` — the source-of-truth identity.
- `draft` — what the user sees and edits.
- `saved` — the last persisted version (used to compute `dirty` reliably).
- `dirty` — boolean set by `update`, cleared by `save`.

We keep both `draft` and `saved` so we can show a dirty marker without comparing every field at render time. We don't try to do field-level diffing — granular dirty tracking isn't worth it for this app's scale.

**Auto-save.** Every `update(path, patch)` updates `draft`, sets `dirty = true`, and schedules a 500ms timer. If another `update` arrives for the same path, the prior timer is cleared. When the timer fires, it calls `save(path)`. This produces one disk write per ~half-second of typing, which is plenty fast and produces clean git diffs after the user pauses.

**Closing a dirty tab.** The X button on the tab triggers an internal close. If the tab is dirty, we open a confirm dialog: Save / Discard / Cancel. Save = await save then close. Discard = close without saving. Cancel = leave the tab open.

**Tree click → open tab.** `RequestNode` becomes clickable on its row body; clicking calls `tabsStore.open(path)`. The hover action buttons remain on the row's right edge. The "+" New-folder/New-request flows aren't disturbed because they live in a separate dropdown.

**Why no test for individual editor sub-components.** Each editor sub-component is thin glue between props and `tabsStore.update`. Testing them in isolation duplicates effort; the tabsStore tests already cover state transitions, and we'll get integration coverage from manual smoke testing. We do test `requestStore` (file I/O) and `tabsStore` (state machine) thoroughly.

---

### Task 1: Shared types — full Request shape

**Files:** Modify `src/shared/types.ts`

- [ ] **Step 1: Append the following to `src/shared/types.ts`** (do not touch existing exports):

```ts
export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

export type Auth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; username: string; password: string }
  | { type: 'api-key'; key: string; value: string; in: 'header' | 'query' };

export type Body =
  | { type: 'none' }
  | { type: 'json'; content: string }
  | { type: 'text'; content: string };

export interface Request {
  id: string;
  name: string;
  type: RequestType;
  method?: HttpMethod;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  auth: Auth;
  body: Body;
  /** Present when type === 'graphql'. Phase 8 owns the editor for this. */
  graphql?: { query: string; variables: string };
  /** Phase 5 owns this; included here so reads round-trip cleanly. */
  lastResponse?: unknown;
}
```

- [ ] **Step 2: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors. (No runtime files reference these yet.)

- [ ] **Step 3: Commit**

```bash
git add src/shared/types.ts
git commit -m "feat: shared types for full Request shape (KeyValue, Auth, Body)"
```

---

### Task 2: Main — request file read/update + IPC + preload + api types

**Files:**
- Create: `src/main/requestStore.ts`
- Create: `src/test/requestStore.test.ts`
- Modify: `src/main/ipc/projectStore.ts` — add 2 handlers
- Modify: `src/shared/api.ts`
- Modify: `src/preload.ts`

TDD: failing test first.

- [ ] **Step 1: Write failing test `src/test/requestStore.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('requestStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-req-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  describe('readRequest', () => {
    it('fills defaults for a partial file', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ id: 'x', name: 'X', type: 'http', method: 'GET', url: 'https://e.com' }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.request).toMatchObject({
        id: 'x', name: 'X', type: 'http', method: 'GET', url: 'https://e.com',
        params: [], headers: [],
        auth: { type: 'none' },
        body: { type: 'none' },
      });
    });

    it('preserves existing fields', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({
        id: 'x', name: 'X', type: 'http', method: 'POST', url: 'https://e.com',
        params: [{ key: 'a', value: '1', enabled: true }],
        headers: [{ key: 'X-Trace', value: 't', enabled: true }],
        auth: { type: 'bearer', token: 'abc' },
        body: { type: 'json', content: '{}' },
      }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.request.params).toEqual([{ key: 'a', value: '1', enabled: true }]);
      expect(r.request.headers).toEqual([{ key: 'X-Trace', value: 't', enabled: true }]);
      expect(r.request.auth).toEqual({ type: 'bearer', token: 'abc' });
      expect(r.request.body).toEqual({ type: 'json', content: '{}' });
    });

    it('mints an id if one is missing', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ name: 'X', type: 'http', url: '' }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(typeof r.request.id).toBe('string');
      expect(r.request.id.length).toBeGreaterThan(0);
    });

    it('returns not-found when the file does not exist', async () => {
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(join(dir, 'nope.req.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });

    it('returns invalid for corrupt JSON', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, 'not json');
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('fs');
    });
  });

  describe('updateRequest', () => {
    it('writes the full request to disk', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ id: 'x', name: 'X', type: 'http', method: 'GET', url: '' }));
      const { updateRequest } = await import('@/main/requestStore');
      const r = await updateRequest(path, {
        id: 'x',
        name: 'X',
        type: 'http',
        method: 'POST',
        url: 'https://e.com',
        params: [{ key: 'a', value: '1', enabled: true }],
        headers: [],
        auth: { type: 'bearer', token: 'abc' },
        body: { type: 'json', content: '{}' },
      });
      expect(r.ok).toBe(true);
      const file = JSON.parse(readFileSync(path, 'utf8'));
      expect(file.method).toBe('POST');
      expect(file.url).toBe('https://e.com');
      expect(file.params).toEqual([{ key: 'a', value: '1', enabled: true }]);
      expect(file.auth).toEqual({ type: 'bearer', token: 'abc' });
      expect(file.body).toEqual({ type: 'json', content: '{}' });
    });

    it('overwrites unrelated fields atomically (no merge)', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        legacyField: 'should be removed',
      }));
      const { updateRequest } = await import('@/main/requestStore');
      await updateRequest(path, {
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
      });
      const file = JSON.parse(readFileSync(path, 'utf8'));
      expect(file.legacyField).toBeUndefined();
    });

    it('returns not-found when the file does not exist', async () => {
      const { updateRequest } = await import('@/main/requestStore');
      const r = await updateRequest(join(dir, 'nope.req.json'), {
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        params: [], headers: [], auth: { type: 'none' }, body: { type: 'none' },
      });
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestStore
```

- [ ] **Step 3: Implement `src/main/requestStore.ts`**

```ts
import { readFile, writeFile, access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type {
  Request,
  KeyValue,
  Auth,
  Body,
  RequestType,
  HttpMethod,
  CrudErrorKind,
} from '@/shared/types';

export type ReadRequestResult =
  | { ok: true; request: Request }
  | { ok: false; kind: CrudErrorKind; message: string };

export type UpdateRequestResult =
  | { ok: true; path: string }
  | { ok: false; kind: CrudErrorKind; message: string };

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

const REQUEST_TYPES = new Set(['http', 'graphql']);
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

const isKeyValue = (v: unknown): v is KeyValue =>
  typeof v === 'object' && v !== null
  && typeof (v as KeyValue).key === 'string'
  && typeof (v as KeyValue).value === 'string'
  && typeof (v as KeyValue).enabled === 'boolean';

const coerceKeyValueArray = (v: unknown): KeyValue[] =>
  Array.isArray(v) ? v.filter(isKeyValue) : [];

const coerceAuth = (v: unknown): Auth => {
  if (typeof v !== 'object' || v === null) return { type: 'none' };
  const a = v as { type?: unknown };
  switch (a.type) {
    case 'bearer': {
      const token = (v as { token?: unknown }).token;
      return { type: 'bearer', token: typeof token === 'string' ? token : '' };
    }
    case 'basic': {
      const username = (v as { username?: unknown }).username;
      const password = (v as { password?: unknown }).password;
      return {
        type: 'basic',
        username: typeof username === 'string' ? username : '',
        password: typeof password === 'string' ? password : '',
      };
    }
    case 'api-key': {
      const key = (v as { key?: unknown }).key;
      const value = (v as { value?: unknown }).value;
      const inField = (v as { in?: unknown }).in;
      return {
        type: 'api-key',
        key: typeof key === 'string' ? key : '',
        value: typeof value === 'string' ? value : '',
        in: inField === 'query' ? 'query' : 'header',
      };
    }
    default:
      return { type: 'none' };
  }
};

const coerceBody = (v: unknown): Body => {
  if (typeof v !== 'object' || v === null) return { type: 'none' };
  const b = v as { type?: unknown; content?: unknown };
  if (b.type === 'json' || b.type === 'text') {
    return { type: b.type, content: typeof b.content === 'string' ? b.content : '' };
  }
  return { type: 'none' };
};

const fillDefaults = (raw: unknown): Request => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const type: RequestType = REQUEST_TYPES.has(r.type as string) ? (r.type as RequestType) : 'http';
  const method: HttpMethod | undefined = HTTP_METHODS.has(r.method as string)
    ? (r.method as HttpMethod)
    : type === 'http' ? 'GET' : undefined;
  const graphql =
    type === 'graphql' && typeof r.graphql === 'object' && r.graphql !== null
      ? {
        query: typeof (r.graphql as { query?: unknown }).query === 'string' ? (r.graphql as { query: string }).query : '',
        variables: typeof (r.graphql as { variables?: unknown }).variables === 'string' ? (r.graphql as { variables: string }).variables : '',
      }
      : undefined;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : randomUUID(),
    name: typeof r.name === 'string' ? r.name : '',
    type,
    ...(method ? { method } : {}),
    url: typeof r.url === 'string' ? r.url : '',
    params: coerceKeyValueArray(r.params),
    headers: coerceKeyValueArray(r.headers),
    auth: coerceAuth(r.auth),
    body: coerceBody(r.body),
    ...(graphql ? { graphql } : {}),
    ...(r.lastResponse !== undefined ? { lastResponse: r.lastResponse } : {}),
  };
};

export const readRequest = async (path: string): Promise<ReadRequestResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    const raw = await readFile(path, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, kind: 'fs', message: `Invalid JSON: ${msg}` };
    }
    return { ok: true, request: fillDefaults(parsed) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'fs', message };
  }
};

export const updateRequest = async (path: string, request: Request): Promise<UpdateRequestResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await writeFile(path, JSON.stringify(request, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'fs', message };
  }
};
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestStore
```

Expected: 8 passed.

- [ ] **Step 5: Add IPC handlers — append to `src/main/ipc/projectStore.ts`**

Read the current file, then add an `import` for the new functions and two `ipcMain.handle` calls inside `registerProjectStoreHandlers`:

```ts
import {
  createProject, renameProject, deleteProject,
  createFolder, renameFolder, deleteFolder,
  createRequest, renameRequest, deleteRequest,
} from '@/main/projectStore';
import { readRequest, updateRequest } from '@/main/requestStore';
import type { NewRequestInput, Request } from '@/shared/types';

export const registerProjectStoreHandlers = () => {
  // ...existing handlers stay as-is...

  // New for Phase 4:
  ipcMain.handle('requests.read', (_e, path: string) => readRequest(path));
  ipcMain.handle('requests.update', (_e, path: string, request: Request) =>
    updateRequest(path, request));
};
```

If you reproduce the full file, keep all 9 existing handlers and add the 2 new ones at the bottom of `registerProjectStoreHandlers`.

- [ ] **Step 6: Extend `DginxApi` in `src/shared/api.ts`**

Inside the `requests` namespace, add `read` and `update`:

```ts
  requests: {
    create: (parentPath: string, input: NewRequestInput) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
    read: (path: string) => Promise<ReadRequestResult>;
    update: (path: string, request: Request) => Promise<UpdateRequestResult>;
  };
```

Add the imports at the top:

```ts
import type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  NewRequestInput,
  Request,
} from './types';

// Inline these two types in api.ts to avoid making the renderer
// import from '@/main/...':
export type ReadRequestResult =
  | { ok: true; request: Request }
  | { ok: false; kind: CrudResult extends { ok: false; kind: infer K } ? K : never; message: string };

export type UpdateRequestResult =
  | { ok: true; path: string }
  | { ok: false; kind: CrudResult extends { ok: false; kind: infer K } ? K : never; message: string };
```

Also re-export `Request` at the bottom:

```ts
export type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  NewRequestInput,
  Request,
};
```

- [ ] **Step 7: Add to `src/preload.ts`**

Inside the `requests` block:

```ts
requests: {
  create: (parentPath, input) => ipcRenderer.invoke('requests.create', parentPath, input),
  rename: (path, newName) => ipcRenderer.invoke('requests.rename', path, newName),
  delete: (path) => ipcRenderer.invoke('requests.delete', path),
  read: (path) => ipcRenderer.invoke('requests.read', path),
  update: (path, request) => ipcRenderer.invoke('requests.update', path, request),
},
```

- [ ] **Step 8: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors, all tests pass (Phase 3's 64 + 8 new requestStore = 72).

- [ ] **Step 9: Commit**

```bash
git add src/main/requestStore.ts src/test/requestStore.test.ts src/main/ipc/projectStore.ts src/shared/api.ts src/preload.ts
git commit -m "feat: requestStore for read/update + IPC + preload + api types"
```

---

### Task 3: Tabs store

**Files:**
- Create: `src/renderer/state/tabsStore.ts`
- Create: `src/test/tabsStore.test.ts`

TDD. The store owns: open tabs, the active tab path, and per-tab `draft` / `saved` / `dirty`. It also owns the auto-save debounce timers.

- [ ] **Step 1: Write failing test `src/test/tabsStore.test.ts`**

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Request } from '@/shared/types';

const makeRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r-' + Math.random(), name: 'R', type: 'http', method: 'GET', url: '',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

const installApi = (overrides: Partial<{
  read: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
}> = {}) => {
  const read = overrides.read ?? vi.fn().mockImplementation(async (path: string) => ({
    ok: true, request: makeRequest({ id: path, name: 'name-of-' + path }),
  }));
  const update = overrides.update ?? vi.fn().mockResolvedValue({ ok: true, path: 'p' });
  Object.defineProperty(window, 'api', {
    value: {
      ping: vi.fn(),
      workspace: { getSavedPath: vi.fn(), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn() },
      projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      folders: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
      requests: { create: vi.fn(), rename: vi.fn(), delete: vi.fn(), read, update },
    },
    writable: true, configurable: true,
  });
  return { read, update };
};

describe('tabsStore', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('open() loads a request and sets it active', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/p/login.req.json');
    const s = useTabsStore.getState();
    expect(s.tabs).toHaveLength(1);
    expect(s.tabs[0].path).toBe('/p/login.req.json');
    expect(s.tabs[0].dirty).toBe(false);
    expect(s.activePath).toBe('/p/login.req.json');
  });

  it('open() on an already-open path just focuses it', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    expect(useTabsStore.getState().activePath).toBe('/b.req.json');
    await useTabsStore.getState().open('/a.req.json');
    expect(useTabsStore.getState().activePath).toBe('/a.req.json');
    expect(useTabsStore.getState().tabs).toHaveLength(2);
  });

  it('update() marks the tab dirty and patches draft', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    const tab = useTabsStore.getState().tabs[0];
    expect(tab.dirty).toBe(true);
    expect(tab.draft.url).toBe('https://e.com');
  });

  it('save() persists draft and clears dirty', async () => {
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    await useTabsStore.getState().save('/a.req.json');
    expect(update).toHaveBeenCalled();
    const tab = useTabsStore.getState().tabs[0];
    expect(tab.dirty).toBe(false);
    expect(tab.saved.url).toBe('https://e.com');
  });

  it('save() on a clean tab is a no-op (no IPC call)', async () => {
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().save('/a.req.json');
    expect(update).not.toHaveBeenCalled();
  });

  it('debounced save fires after the timeout', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('rapid updates coalesce into one save', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    installApi({ update });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'a' });
    await vi.advanceTimersByTimeAsync(200);
    useTabsStore.getState().update('/a.req.json', { url: 'ab' });
    await vi.advanceTimersByTimeAsync(200);
    useTabsStore.getState().update('/a.req.json', { url: 'abc' });
    await vi.advanceTimersByTimeAsync(600);
    expect(update).toHaveBeenCalledTimes(1);
    expect((update.mock.calls[0][1] as Request).url).toBe('abc');
  });

  it('close() removes the tab and picks a neighbor as active', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    await useTabsStore.getState().open('/c.req.json');
    useTabsStore.getState().close('/b.req.json');
    expect(useTabsStore.getState().tabs.map((t) => t.path)).toEqual(['/a.req.json', '/c.req.json']);
    expect(useTabsStore.getState().activePath).toBe('/c.req.json');
  });

  it('close() the only tab clears activePath', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().close('/a.req.json');
    expect(useTabsStore.getState().tabs).toHaveLength(0);
    expect(useTabsStore.getState().activePath).toBeNull();
  });

  it('setActive() switches the active tab', async () => {
    installApi();
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    await useTabsStore.getState().open('/b.req.json');
    useTabsStore.getState().setActive('/a.req.json');
    expect(useTabsStore.getState().activePath).toBe('/a.req.json');
  });

  it('open() that fails to read returns and surfaces the error', async () => {
    installApi({
      read: vi.fn().mockResolvedValue({ ok: false, kind: 'not-found', message: 'gone' }),
    });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    const result = await useTabsStore.getState().open('/missing.req.json');
    expect(result.ok).toBe(false);
    expect(useTabsStore.getState().tabs).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- tabsStore
```

- [ ] **Step 3: Implement `src/renderer/state/tabsStore.ts`**

```ts
import { create } from 'zustand';
import { api } from '@/renderer/lib/api';
import type { Request } from '@/shared/types';

export interface Tab {
  path: string;
  draft: Request;
  saved: Request;
  dirty: boolean;
}

export type OpenResult =
  | { ok: true }
  | { ok: false; kind: string; message: string };

interface TabsState {
  tabs: Tab[];
  activePath: string | null;

  open: (path: string) => Promise<OpenResult>;
  close: (path: string) => void;
  setActive: (path: string) => void;
  update: (path: string, patch: Partial<Request>) => void;
  save: (path: string) => Promise<void>;
  saveAll: () => Promise<void>;
}

const SAVE_DEBOUNCE_MS = 500;

const saveTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

const cancelTimer = (path: string) => {
  const t = saveTimers.get(path);
  if (t) clearTimeout(t);
  saveTimers.delete(path);
};

const scheduleSave = (path: string) => {
  cancelTimer(path);
  const t = setTimeout(() => {
    saveTimers.delete(path);
    void useTabsStore.getState().save(path);
  }, SAVE_DEBOUNCE_MS);
  saveTimers.set(path, t);
};

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [],
  activePath: null,

  open: async (path) => {
    const existing = get().tabs.find((t) => t.path === path);
    if (existing) {
      set({ activePath: path });
      return { ok: true };
    }
    const result = await api.requests.read(path);
    if (!result.ok) return { ok: false, kind: result.kind, message: result.message };
    const request = result.request;
    set({
      tabs: [...get().tabs, { path, draft: request, saved: request, dirty: false }],
      activePath: path,
    });
    return { ok: true };
  },

  close: (path) => {
    cancelTimer(path);
    const tabs = get().tabs;
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx === -1) return;
    const next = [...tabs.slice(0, idx), ...tabs.slice(idx + 1)];
    let activePath = get().activePath;
    if (activePath === path) {
      activePath = next[idx]?.path ?? next[idx - 1]?.path ?? null;
    }
    set({ tabs: next, activePath });
  },

  setActive: (path) => {
    if (get().tabs.some((t) => t.path === path)) {
      set({ activePath: path });
    }
  },

  update: (path, patch) => {
    set({
      tabs: get().tabs.map((t) =>
        t.path === path ? { ...t, draft: { ...t.draft, ...patch }, dirty: true } : t,
      ),
    });
    scheduleSave(path);
  },

  save: async (path) => {
    const tab = get().tabs.find((t) => t.path === path);
    if (!tab || !tab.dirty) return;
    cancelTimer(path);
    const draft = tab.draft;
    const r = await api.requests.update(path, draft);
    if (!r.ok) return; // leave dirty; next update or save attempt will retry
    set({
      tabs: get().tabs.map((t) =>
        t.path === path ? { ...t, saved: draft, dirty: false } : t,
      ),
    });
  },

  saveAll: async () => {
    const dirty = get().tabs.filter((t) => t.dirty).map((t) => t.path);
    await Promise.all(dirty.map((p) => get().save(p)));
  },
}));
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- tabsStore
```

Expected: 11 passed.

- [ ] **Step 5: Run full suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test
```

- [ ] **Step 6: Commit**

```bash
git add src/renderer/state/tabsStore.ts src/test/tabsStore.test.ts
git commit -m "feat: tabsStore with open/close/active/update + debounced auto-save + tests"
```

---

### Task 4: Editor sub-components

**Files:**
- Create: `src/renderer/components/editor/MethodPicker.tsx`
- Create: `src/renderer/components/editor/UrlBar.tsx`
- Create: `src/renderer/components/editor/KeyValueRows.tsx`
- Create: `src/renderer/components/editor/ParamsPanel.tsx`
- Create: `src/renderer/components/editor/HeadersPanel.tsx`
- Create: `src/renderer/components/editor/AuthPanel.tsx`
- Create: `src/renderer/components/editor/BodyPanel.tsx`

These are pure controlled components: take props (`request` and `onChange`), call `onChange` with patches. The integration point is `RequestEditor` (Task 5), which wires `onChange` to `tabsStore.update`.

- [ ] **Step 1: `MethodPicker.tsx`**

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
}

export function MethodPicker({ value, onChange }: Props) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as HttpMethod)}
      className={`h-9 rounded-md border border-border bg-background px-2 font-mono text-xs font-semibold uppercase ${colorFor[value]}`}
    >
      {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  );
}
```

- [ ] **Step 2: `UrlBar.tsx`**

```tsx
import type { HttpMethod } from '@/shared/types';
import { MethodPicker } from './MethodPicker';

interface Props {
  method: HttpMethod;
  url: string;
  onMethodChange: (m: HttpMethod) => void;
  onUrlChange: (u: string) => void;
}

export function UrlBar({ method, url, onMethodChange, onUrlChange }: Props) {
  return (
    <div className="flex gap-2">
      <MethodPicker value={method} onChange={onMethodChange} />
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

- [ ] **Step 3: `KeyValueRows.tsx`**

```tsx
import { Trash2, Plus } from 'lucide-react';
import type { KeyValue } from '@/shared/types';

interface Props {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}

const emptyRow = (): KeyValue => ({ key: '', value: '', enabled: true });

export function KeyValueRows({
  rows,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
}: Props) {
  const replaceAt = (i: number, next: KeyValue) =>
    onChange(rows.map((r, idx) => idx === i ? next : r));
  const removeAt = (i: number) =>
    onChange(rows.filter((_, idx) => idx !== i));
  const append = () =>
    onChange([...rows, emptyRow()]);

  return (
    <div className="space-y-1">
      {rows.length === 0 && (
        <div className="text-xs text-muted-foreground">No entries.</div>
      )}
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => replaceAt(i, { ...row, enabled: e.target.checked })}
            aria-label="enabled"
          />
          <input
            type="text"
            value={row.key}
            onChange={(e) => replaceAt(i, { ...row, key: e.target.value })}
            placeholder={keyPlaceholder}
            className="h-8 flex-1 rounded-md border border-border bg-background px-2 font-mono text-xs"
          />
          <input
            type="text"
            value={row.value}
            onChange={(e) => replaceAt(i, { ...row, value: e.target.value })}
            placeholder={valuePlaceholder}
            className="h-8 flex-[2] rounded-md border border-border bg-background px-2 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() => removeAt(i)}
            aria-label="remove row"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={append}
        className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-3 w-3" /> Add row
      </button>
    </div>
  );
}
```

- [ ] **Step 4: `ParamsPanel.tsx`**

```tsx
import type { KeyValue } from '@/shared/types';
import { KeyValueRows } from './KeyValueRows';

interface Props {
  value: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}

export function ParamsPanel({ value, onChange }: Props) {
  return <KeyValueRows rows={value} onChange={onChange} keyPlaceholder="param" valuePlaceholder="value" />;
}
```

- [ ] **Step 5: `HeadersPanel.tsx`**

```tsx
import type { KeyValue } from '@/shared/types';
import { KeyValueRows } from './KeyValueRows';

interface Props {
  value: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}

export function HeadersPanel({ value, onChange }: Props) {
  return <KeyValueRows rows={value} onChange={onChange} keyPlaceholder="Header" valuePlaceholder="Value" />;
}
```

- [ ] **Step 6: `AuthPanel.tsx`**

```tsx
import type { Auth } from '@/shared/types';

interface Props {
  value: Auth;
  onChange: (a: Auth) => void;
}

const TYPES: Array<{ key: Auth['type']; label: string }> = [
  { key: 'none', label: 'None' },
  { key: 'bearer', label: 'Bearer' },
  { key: 'basic', label: 'Basic' },
  { key: 'api-key', label: 'API key' },
];

export function AuthPanel({ value, onChange }: Props) {
  const setType = (t: Auth['type']) => {
    if (t === value.type) return;
    switch (t) {
      case 'none':    onChange({ type: 'none' }); break;
      case 'bearer':  onChange({ type: 'bearer', token: '' }); break;
      case 'basic':   onChange({ type: 'basic', username: '', password: '' }); break;
      case 'api-key': onChange({ type: 'api-key', key: '', value: '', in: 'header' }); break;
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={`rounded-md border border-border px-3 py-1.5 text-xs ${value.type === t.key ? 'bg-accent' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {value.type === 'bearer' && (
        <label className="block text-xs text-muted-foreground">
          Token
          <input
            type="text"
            value={value.token}
            onChange={(e) => onChange({ type: 'bearer', token: e.target.value })}
            className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
          />
        </label>
      )}
      {value.type === 'basic' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-muted-foreground">
            Username
            <input
              type="text"
              value={value.username}
              onChange={(e) => onChange({ type: 'basic', username: e.target.value, password: value.password })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </label>
          <label className="block text-xs text-muted-foreground">
            Password
            <input
              type="password"
              value={value.password}
              onChange={(e) => onChange({ type: 'basic', username: value.username, password: e.target.value })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </label>
        </div>
      )}
      {value.type === 'api-key' && (
        <div className="grid grid-cols-3 gap-2">
          <label className="block text-xs text-muted-foreground">
            Key
            <input
              type="text"
              value={value.key}
              onChange={(e) => onChange({ ...value, key: e.target.value })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </label>
          <label className="block text-xs text-muted-foreground">
            Value
            <input
              type="text"
              value={value.value}
              onChange={(e) => onChange({ ...value, value: e.target.value })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 font-mono text-xs"
            />
          </label>
          <label className="block text-xs text-muted-foreground">
            In
            <select
              value={value.in}
              onChange={(e) => onChange({ ...value, in: e.target.value as 'header' | 'query' })}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
            >
              <option value="header">Header</option>
              <option value="query">Query</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 7: `BodyPanel.tsx`**

```tsx
import type { Body } from '@/shared/types';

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
  const setType = (t: Body['type']) => {
    if (t === value.type) return;
    if (t === 'none') onChange({ type: 'none' });
    else onChange({ type: t, content: value.type === 'none' ? '' : value.content });
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex gap-2">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={`rounded-md border border-border px-3 py-1.5 text-xs ${value.type === t.key ? 'bg-accent' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {value.type !== 'none' && (
        <textarea
          value={value.content}
          onChange={(e) => onChange({ type: value.type, content: e.target.value })}
          spellCheck={false}
          className="flex-1 resize-none rounded-md border border-border bg-background p-2 font-mono text-xs"
          placeholder={value.type === 'json' ? '{ "key": "value" }' : 'Plain text body'}
        />
      )}
      {value.type === 'none' && (
        <div className="text-xs text-muted-foreground">This request has no body.</div>
      )}
    </div>
  );
}
```

- [ ] **Step 8: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 9: Commit**

```bash
git add src/renderer/components/editor
git commit -m "feat: editor sub-components — UrlBar, MethodPicker, KeyValueRows, Params, Headers, Auth, Body panels"
```

---

### Task 5: TabBar + RequestEditor + AppShell wiring + Tree click-to-open

**Files:**
- Create: `src/renderer/components/TabBar.tsx`
- Create: `src/renderer/components/RequestEditor.tsx`
- Modify: `src/renderer/components/AppShell.tsx`
- Modify: `src/renderer/components/Tree.tsx` — `RequestNode` opens tab on row click

- [ ] **Step 1: Create `src/renderer/components/TabBar.tsx`**

```tsx
import { X, Circle } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { cn } from '@/renderer/lib/cn';

export function TabBar() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const setActive = useTabsStore((s) => s.setActive);
  const close = useTabsStore((s) => s.close);

  if (tabs.length === 0) return null;

  return (
    <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border">
      {tabs.map((tab) => {
        const active = tab.path === activePath;
        return (
          <div
            key={tab.path}
            className={cn(
              'group flex shrink-0 cursor-pointer items-center gap-2 border-r border-border px-3 text-xs',
              active ? 'bg-background' : 'bg-muted hover:bg-accent',
            )}
            onClick={() => setActive(tab.path)}
          >
            <span className="max-w-[14rem] truncate">{tab.draft.name || 'Untitled'}</span>
            {tab.dirty && <Circle className="h-2 w-2 fill-current text-amber-500" />}
            <button
              type="button"
              aria-label={`Close ${tab.draft.name || 'tab'}`}
              onClick={(e) => { e.stopPropagation(); close(tab.path); }}
              className="rounded p-0.5 opacity-50 hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Create `src/renderer/components/RequestEditor.tsx`**

```tsx
import { useState } from 'react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Auth, Body, HttpMethod, KeyValue, Request } from '@/shared/types';
import { UrlBar } from './editor/UrlBar';
import { ParamsPanel } from './editor/ParamsPanel';
import { HeadersPanel } from './editor/HeadersPanel';
import { AuthPanel } from './editor/AuthPanel';
import { BodyPanel } from './editor/BodyPanel';
import { cn } from '@/renderer/lib/cn';

type Section = 'params' | 'headers' | 'auth' | 'body';

const SECTIONS: Array<{ key: Section; label: string }> = [
  { key: 'params', label: 'Params' },
  { key: 'headers', label: 'Headers' },
  { key: 'auth', label: 'Auth' },
  { key: 'body', label: 'Body' },
];

export function RequestEditor() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const update = useTabsStore((s) => s.update);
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
  const setPatch = (patch: Partial<Request>) => update(tab.path, patch);

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <UrlBar
        method={r.method ?? 'GET'}
        url={r.url}
        onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
        onUrlChange={(u) => setPatch({ url: u })}
      />
      <div className="flex gap-1 border-b border-border">
        {SECTIONS.map((s) => (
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
        {section === 'body' && (
          <BodyPanel value={r.body} onChange={(b: Body) => setPatch({ body: b })} />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Modify `src/renderer/components/AppShell.tsx`**

Replace the request placeholder pane with `<TabBar />` + `<RequestEditor />`.

```tsx
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from 'react-resizable-panels';
import { ThemeToggle } from './ThemeToggle';
import { Sidebar } from './Sidebar';
import { TabBar } from './TabBar';
import { RequestEditor } from './RequestEditor';

export function AppShell() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span className="text-sm font-semibold">dginxClient</span>
        <ThemeToggle />
      </header>
      <div className="flex-1 overflow-hidden">
        <PanelGroup orientation="horizontal">
          <Panel defaultSize={22} minSize={15}>
            <div data-testid="app-sidebar" className="h-full border-r border-border">
              <Sidebar />
            </div>
          </Panel>
          <PanelResizeHandle className="w-px bg-border data-[resize-handle-state=hover]:bg-ring" />
          <Panel defaultSize={78}>
            <PanelGroup orientation="vertical">
              <Panel defaultSize={50} minSize={20}>
                <section data-testid="app-request" className="flex h-full flex-col">
                  <TabBar />
                  <div className="flex-1 overflow-hidden">
                    <RequestEditor />
                  </div>
                </section>
              </Panel>
              <PanelResizeHandle className="h-px bg-border data-[resize-handle-state=hover]:bg-ring" />
              <Panel defaultSize={50} minSize={20}>
                <section data-testid="app-response" className="h-full overflow-auto p-3 text-sm text-muted-foreground">
                  Response viewer (placeholder)
                </section>
              </Panel>
            </PanelGroup>
          </Panel>
        </PanelGroup>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Modify `src/renderer/components/Tree.tsx` — make `RequestNode` open the tab on click**

Add `useTabsStore` import at the top:

```ts
import { useTabsStore } from '@/renderer/state/tabsStore';
```

Inside `RequestNode`, add the handler and wire it to the row's clickable area. The row currently shows the method badge, name, and (on hover) actions. Make the badge + name area clickable:

```tsx
export function RequestNode({ req }: { req: RequestRef }) {
  const renameRequest = useWorkspaceStore((s) => s.renameRequest);
  const deleteRequest = useWorkspaceStore((s) => s.deleteRequest);
  const openTab = useTabsStore((s) => s.open);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const label = req.type === 'graphql' ? 'GQL' : (req.method ?? '?');
  const color = req.type === 'graphql' ? 'text-fuchsia-500' : methodColor[label] ?? 'text-muted-foreground';

  return (
    <>
      <div className="group flex items-center gap-2 rounded px-2 py-1 hover:bg-accent">
        <button
          type="button"
          onClick={() => { if (!editing) void openTab(req.path); }}
          className="flex flex-1 items-center gap-2 text-left"
        >
          <span className={`w-12 shrink-0 font-mono text-[10px] font-semibold uppercase ${color}`}>{label}</span>
          {editing ? (
            <InlineNameEditor
              initial={req.name}
              onSubmit={async (v) => { setEditing(false); if (v !== req.name) await renameRequest(req.path, v); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <span className="truncate text-sm">{req.name}</span>
          )}
        </button>
        {!editing && (
          <HoverActions>
            <DropdownMenu trigger={<IconBtn onClick={() => undefined} label="Request actions"><MoreHorizontal className="h-3.5 w-3.5" /></IconBtn>}>
              <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => setConfirmDel(true)}><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
            </DropdownMenu>
          </HoverActions>
        )}
      </div>
      <ConfirmDeleteDialog
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        entity="request"
        name={req.name}
        onConfirm={() => deleteRequest(req.path)}
      />
    </>
  );
}
```

(The `InlineNameEditor`'s `onClick={(e) => e.stopPropagation()}` already prevents the surrounding row button from firing when clicking the editor field.)

- [ ] **Step 5: Type check + lint**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm run lint 2>&1 | tail -10
```

Expected: 0 errors.

- [ ] **Step 6: Run full test suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test
```

Expected: all tests pass. The existing Sidebar tests should still work because `RequestNode` is still inside `Sidebar`. If a Sidebar test fails because the row is now a button (not a div), update the test to use `getByRole('button', { name: ... })` for the request name lookup OR keep the existing `getByText` if the name is still rendered as text inside the button.

If a test fails because `useTabsStore` isn't mocked, add an `installStore` extension that mocks it (or just attach a real store — it should work since it doesn't need IPC for unit tests as long as the test doesn't trigger `open`).

Specifically, the existing `'reveals nested requests when folder is expanded'` test calls `fireEvent.click(screen.getByText('auth'))`. That should still work — the auth folder's button hasn't changed. But the `'shows root-level requests when project is expanded'` test asserts `screen.getByText('Login')` — this name is now inside a button, but `getByText` will still find it.

If you see "Cannot read properties of undefined (reading 'open')" errors in tests, mock `useTabsStore`. Add this near `installStore`:

```ts
vi.doMock('@/renderer/state/tabsStore', () => ({
  useTabsStore: ((selector: (s: unknown) => unknown) => selector({
    tabs: [], activePath: null,
    open: vi.fn(), close: vi.fn(), setActive: vi.fn(),
    update: vi.fn(), save: vi.fn(), saveAll: vi.fn(),
  })) as unknown,
}));
```

Add this `vi.doMock` inside the existing `installStore` helper (or after it, before each test) so the mock is in place when `RequestNode` is rendered.

- [ ] **Step 7: Renderer build sanity**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

Expected: build succeeds.

- [ ] **Step 8: Commit**

```bash
git add src/renderer/components/TabBar.tsx src/renderer/components/RequestEditor.tsx src/renderer/components/AppShell.tsx src/renderer/components/Tree.tsx src/test/Sidebar.test.tsx
git commit -m "feat: TabBar + RequestEditor wired into AppShell; Tree row clicks open requests as tabs"
```

---

### Task 6: Dirty-close confirm dialog

**Files:**
- Modify: `src/renderer/components/TabBar.tsx`

When the user clicks the X on a dirty tab, show a Save / Discard / Cancel dialog instead of closing immediately. Reuse the `Dialog` primitive.

- [ ] **Step 1: Replace `src/renderer/components/TabBar.tsx`**

```tsx
import { useState } from 'react';
import { X, Circle } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import { cn } from '@/renderer/lib/cn';
import { Dialog } from './ui/Dialog';

interface CloseRequest { path: string; name: string }

export function TabBar() {
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const setActive = useTabsStore((s) => s.setActive);
  const close = useTabsStore((s) => s.close);
  const save = useTabsStore((s) => s.save);

  const [pendingClose, setPendingClose] = useState<CloseRequest | null>(null);

  if (tabs.length === 0) return null;

  const requestClose = (path: string, name: string) => {
    const tab = tabs.find((t) => t.path === path);
    if (!tab || !tab.dirty) {
      close(path);
      return;
    }
    setPendingClose({ path, name });
  };

  const closeNow = () => {
    if (pendingClose) close(pendingClose.path);
    setPendingClose(null);
  };

  const saveAndClose = async () => {
    if (!pendingClose) return;
    await save(pendingClose.path);
    close(pendingClose.path);
    setPendingClose(null);
  };

  return (
    <>
      <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border">
        {tabs.map((tab) => {
          const active = tab.path === activePath;
          return (
            <div
              key={tab.path}
              className={cn(
                'group flex shrink-0 cursor-pointer items-center gap-2 border-r border-border px-3 text-xs',
                active ? 'bg-background' : 'bg-muted hover:bg-accent',
              )}
              onClick={() => setActive(tab.path)}
            >
              <span className="max-w-[14rem] truncate">{tab.draft.name || 'Untitled'}</span>
              {tab.dirty && <Circle className="h-2 w-2 fill-current text-amber-500" />}
              <button
                type="button"
                aria-label={`Close ${tab.draft.name || 'tab'}`}
                onClick={(e) => { e.stopPropagation(); requestClose(tab.path, tab.draft.name); }}
                className="rounded p-0.5 opacity-50 hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
      <Dialog
        open={pendingClose !== null}
        onClose={() => setPendingClose(null)}
        title="Unsaved changes"
      >
        <p className="text-sm">
          The request <span className="font-mono">{pendingClose?.name}</span> has unsaved changes.
          Save before closing?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingClose(null)}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={closeNow}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void saveAndClose()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Save
          </button>
        </div>
      </Dialog>
    </>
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
git add src/renderer/components/TabBar.tsx
git commit -m "feat: confirm dialog on closing a dirty tab (Save / Discard / Cancel)"
```

---

### Task 7: Boot verification

**Files:** none.

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Run through this manual checklist**

Use the existing workspace from earlier phases (or create a new project + a few requests).

1. **Click a request in the sidebar.** It opens as a tab in the main pane. The URL bar shows the saved URL (or empty), the method picker matches the saved method.
2. **Click another request.** A second tab appears. The active tab switches to the new one.
3. **Click the first tab.** Active tab switches back. Form state matches the first request.
4. **Edit the URL** in the active tab. Within ~500ms after typing stops, you should see the dirty dot (amber circle) appear, then disappear once saved. Open the file in Finder/Explorer to verify the new URL is on disk.
5. **Switch to "Headers" sub-tab.** Add a row with checkbox + key + value. Wait — saved.
6. **Switch to "Auth".** Pick "Bearer", type a token. Saved.
7. **Switch to "Body".** Pick JSON, type `{"hello": "world"}`. Saved.
8. **Refresh test.** Quit and relaunch. Reopen the same request. URL, method, headers, auth, body should all be the values you set.
9. **Dirty close.** Edit the URL. Immediately (within 500ms before auto-save fires) click X on the tab. A "Unsaved changes" dialog appears with Save / Discard / Cancel.
   - Cancel keeps the tab open.
   - Discard closes without saving (open the file to verify it didn't persist).
   - Save persists then closes.
10. **Open many tabs**, drag the tab bar — it scrolls horizontally if too many.
11. **Empty state.** Close all tabs. The editor pane shows "Click a request in the sidebar to open it."

If anything fails, capture the error.

- [ ] **Step 3: Commit any fixes**

If the manual smoke test surfaced issues, commit fixes with descriptive messages.

---

## Definition of Done for Phase 4

- Clicking a request opens it as a tab; clicking again focuses; second click on a different request adds a new tab.
- URL, method, params, headers, auth (bearer/basic/api-key), and body (json/text) all editable.
- Edits auto-save 500ms after typing stops; dirty dot reflects state correctly.
- Closing a dirty tab prompts Save/Discard/Cancel.
- All tests pass: previous phases + requestStore (8) + tabsStore (11) = 83+ total.
- `npx tsc --noEmit` passes.
- `npm run lint` passes.
- All commits on `develop`.

## Out of Scope (next phases)

- **Phase 5:** Send button, send pipeline, response viewer, `lastResponse` persistence.
- **Phase 6:** Environments + variable resolution, env panel, env switcher.
- **Phase 7:** OAuth 2.0 (deferred).
- **Phase 8:** GraphQL editor.
- **Phase 9:** Polish, file watcher, error boundaries.
