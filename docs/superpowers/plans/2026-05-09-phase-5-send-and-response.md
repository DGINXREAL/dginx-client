# Phase 5: Send & Response Viewer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Click Send to execute the open request through Node `undici` in main; render the response (status, time, size, formatted body, headers) in the response pane; persist the response to the request's file so reopening it shows the prior result.

**Architecture:** Main gains an `httpExecutor` (pure HTTP via undici) and a thin `requestRunner` that orchestrates: save the current draft → execute → write the response back to the same file → return a `RunResult` to the renderer. Errors are values (`RunResult` is a discriminated union); no exceptions cross IPC. Renderer's `tabsStore` gains per-tab `response` and `sending` state plus a `send(path)` action. A new `ResponseViewer` replaces the response-pane placeholder.

**Tech Stack:** Same as Phase 4. New runtime dep: `undici`.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

**Out of scope (this phase):**
- Variable resolution (`{{var}}`) — Phase 6 owns it. We send the URL/headers/body verbatim.
- Request cancel/abort UI — covered as a follow-up; the executor still passes an abort signal so it's easy to wire later.
- Binary/large response handling — bodies are read as UTF-8 text; if content-type is binary, we surface a "Binary, N bytes" notice instead of dumping garbage.
- GraphQL execution — Phase 8.

---

## File Structure

**Created:**

```
src/
├── main/
│   ├── httpExecutor.ts                       (NEW) build + execute via undici, normalize result
│   └── requestRunner.ts                      (NEW) orchestrate executor + persist lastResponse
├── renderer/
│   └── components/
│       └── ResponseViewer.tsx                (NEW)
└── test/
    ├── httpExecutor.test.ts                  (NEW) uses undici MockAgent
    └── requestRunner.test.ts                 (NEW)
```

**Modified:**

- `src/shared/types.ts` — add `Header`, `RunResult`, `RunErrorKind`, refine `Request.lastResponse` to `RunResult | undefined`.
- `src/shared/api.ts` — add `requests.send`.
- `src/preload.ts` — bridge `requests.send`.
- `src/main/ipc/projectStore.ts` — add `requests.send` handler.
- `src/renderer/state/tabsStore.ts` — add `response`, `sending` per tab; `send(path)` action.
- `src/renderer/components/RequestEditor.tsx` — add Send button next to the URL bar.
- `src/renderer/components/AppShell.tsx` — replace response-pane placeholder with `<ResponseViewer />`.

---

## Design Notes

**Why `undici` and not Node's global `fetch`.** Both are built on the same engine internally, but `undici` exposes `MockAgent` for clean test isolation — we can intercept network calls deterministically without spinning up a real server. This is the only reason we install it explicitly. Production code calls `undici.request` directly.

**The body is always read as text.** Even if the response is JSON, gzip, or whatever, `undici` decodes the encoding and we read the bytes as UTF-8. The viewer decides how to display it. For obviously-binary content (image/*, application/octet-stream, etc.), we don't try to render the bytes — we just show the size. This keeps the executor simple; rich binary handling can come later.

**Auth applied at send time.** The `Auth` config on the request is translated into headers/query params right before we build the undici request. Bearer → `Authorization: Bearer <t>`. Basic → `Authorization: Basic <base64>`. API key → either an extra header or a query-string append based on the `in` field. The user's own headers/params take precedence if there's a conflict (we add auth ones first).

**`requestRunner` writes the file.** The renderer hands the executor an in-memory `Request`. Main runs it, captures the response, and uses `requestStore.updateRequest` to write the *same* request back to disk with `lastResponse` set. This means clicking Send implicitly persists any unsaved draft changes — the renderer doesn't have to coordinate save-then-send. After send returns, the renderer sets `tab.saved = tab.draft` (now including `lastResponse`) and clears `dirty`.

**Pending auto-save timer is cancelled by send.** If the user has a 500ms debounce in flight when they click Send, the renderer cancels it: send is going to write the file anyway and will return authoritative state. Without this, an auto-save could fire after send and clobber the just-written `lastResponse`.

**`RunResult` shape.**

```ts
type RunResult =
  | { ok: true; status: number; statusText: string;
                 headers: Header[]; body: string;
                 isBinary: boolean;
                 timeMs: number; sizeBytes: number }
  | { ok: false; kind: 'network' | 'timeout' | 'invalid-url' | 'tls' | 'aborted' | 'unknown';
                 message: string };
```

We ship `statusText` even though it's redundant with `status` — it makes the viewer's status line more informative (`200 OK`, `404 Not Found`).

We carry `isBinary` so the viewer can decide between rendering the body and rendering a placeholder. The executor sets it based on the response content-type.

---

### Task 1: Shared types — Header / RunResult / Request.lastResponse

**Files:** Modify `src/shared/types.ts`

- [ ] **Step 1: Append to `src/shared/types.ts`** (after the existing exports — and edit the existing `Request` definition to refine `lastResponse`):

```ts
export interface Header {
  name: string;
  value: string;
}

export type RunErrorKind =
  | 'network' | 'timeout' | 'invalid-url' | 'tls' | 'aborted' | 'unknown';

export type RunResult =
  | {
      ok: true;
      status: number;
      statusText: string;
      headers: Header[];
      body: string;
      isBinary: boolean;
      timeMs: number;
      sizeBytes: number;
    }
  | {
      ok: false;
      kind: RunErrorKind;
      message: string;
    };
```

Then change the existing `Request` interface's `lastResponse?: unknown;` line to:

```ts
  lastResponse?: RunResult;
```

(Read the file first, find the `Request` interface, change only that one line.)

- [ ] **Step 2: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors. (If there are errors in `requestStore.ts` because the `lastResponse` field used `unknown`, fix the spread to retain the typed shape — read the file and adjust.)

- [ ] **Step 3: Commit**

```bash
git add src/shared/types.ts src/main/requestStore.ts
git commit -m "feat: shared types for Header / RunResult; Request.lastResponse is typed"
```

---

### Task 2: Main — httpExecutor + tests

**Files:**
- Modify: `package.json` — add `undici`
- Create: `src/main/httpExecutor.ts`
- Create: `src/test/httpExecutor.test.ts`

TDD.

- [ ] **Step 1: Install `undici`**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm install undici@^6
```

(`undici@^6` peers cleanly with Node 22 (Electron 42's bundled runtime). `undici@^7` is also fine if `^6` resolves there; pin whichever installs. If the lockfile conflicts, pick the highest version that doesn't break peer deps.)

- [ ] **Step 2: Write failing test `src/test/httpExecutor.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MockAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import type { Request } from '@/shared/types';

const baseRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: 'https://example.test/path',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('httpExecutor', () => {
  let agent: MockAgent;
  let prevDispatcher: ReturnType<typeof getGlobalDispatcher>;

  beforeEach(() => {
    prevDispatcher = getGlobalDispatcher();
    agent = new MockAgent();
    agent.disableNetConnect();
    setGlobalDispatcher(agent);
  });

  afterEach(async () => {
    await agent.close();
    setGlobalDispatcher(prevDispatcher);
  });

  it('GET returns status, body, headers, timing', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/path', method: 'GET' })
      .reply(200, { hello: 'world' }, { headers: { 'content-type': 'application/json' } });

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest());
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.status).toBe(200);
    expect(r.body).toContain('"hello"');
    expect(r.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value).toMatch(/json/);
    expect(typeof r.timeMs).toBe('number');
    expect(r.sizeBytes).toBeGreaterThan(0);
    expect(r.isBinary).toBe(false);
  });

  it('POST with JSON body sends the body', async () => {
    let receivedBody = '';
    agent.get('https://example.test')
      .intercept({ path: '/post', method: 'POST' })
      .reply(201, (opts) => { receivedBody = String(opts.body); return ''; });

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      method: 'POST', url: 'https://example.test/post',
      body: { type: 'json', content: '{"x":1}' },
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.status).toBe(201);
    expect(receivedBody).toBe('{"x":1}');
  });

  it('appends enabled query params', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/q?a=1&c=3', method: 'GET' })
      .reply(200, '');

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      url: 'https://example.test/q',
      params: [
        { key: 'a', value: '1', enabled: true },
        { key: 'b', value: '2', enabled: false },
        { key: 'c', value: '3', enabled: true },
      ],
    }));
    expect(r.ok).toBe(true);
  });

  it('sends enabled headers', async () => {
    let received: Record<string, string> = {};
    agent.get('https://example.test')
      .intercept({ path: '/h', method: 'GET' })
      .reply(200, (opts) => { received = (opts.headers ?? {}) as Record<string, string>; return ''; });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/h',
      headers: [
        { key: 'X-Trace', value: 't1', enabled: true },
        { key: 'X-Skip',  value: 's',  enabled: false },
      ],
    }));
    expect(received['x-trace']).toBe('t1');
    expect(received['x-skip']).toBeUndefined();
  });

  it('applies bearer auth', async () => {
    let auth = '';
    agent.get('https://example.test')
      .intercept({ path: '/b', method: 'GET' })
      .reply(200, (opts) => {
        const headers = (opts.headers ?? {}) as Record<string, string>;
        auth = headers['authorization'] ?? '';
        return '';
      });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/b',
      auth: { type: 'bearer', token: 'abc' },
    }));
    expect(auth).toBe('Bearer abc');
  });

  it('applies basic auth (base64-encoded)', async () => {
    let auth = '';
    agent.get('https://example.test')
      .intercept({ path: '/b', method: 'GET' })
      .reply(200, (opts) => {
        const headers = (opts.headers ?? {}) as Record<string, string>;
        auth = headers['authorization'] ?? '';
        return '';
      });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/b',
      auth: { type: 'basic', username: 'user', password: 'pw' },
    }));
    expect(auth).toBe('Basic ' + Buffer.from('user:pw').toString('base64'));
  });

  it('applies api-key in header', async () => {
    let received: Record<string, string> = {};
    agent.get('https://example.test')
      .intercept({ path: '/k', method: 'GET' })
      .reply(200, (opts) => { received = (opts.headers ?? {}) as Record<string, string>; return ''; });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/k',
      auth: { type: 'api-key', key: 'X-API-Key', value: 'secret', in: 'header' },
    }));
    expect(received['x-api-key']).toBe('secret');
  });

  it('applies api-key in query', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/k?key=secret', method: 'GET' })
      .reply(200, '');
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      url: 'https://example.test/k',
      auth: { type: 'api-key', key: 'key', value: 'secret', in: 'query' },
    }));
    expect(r.ok).toBe(true);
  });

  it('returns network error on intercept-not-matched', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/exists', method: 'GET' })
      .reply(200, '');
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'https://example.test/missing' }));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('network');
  });

  it('returns invalid-url for unparseable URL', async () => {
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'not a url' }));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('invalid-url');
  });

  it('flags binary content-type', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/img', method: 'GET' })
      .reply(200, 'binary-bytes-here', { headers: { 'content-type': 'image/png' } });
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'https://example.test/img' }));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.isBinary).toBe(true);
  });
});
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- httpExecutor
```

- [ ] **Step 4: Implement `src/main/httpExecutor.ts`**

```ts
import { request as undiciRequest } from 'undici';
import type { Auth, Header, KeyValue, Request, RunResult } from '@/shared/types';

const isBinaryContentType = (ct: string): boolean => {
  const lower = ct.toLowerCase();
  if (lower.startsWith('image/')) return true;
  if (lower.startsWith('audio/')) return true;
  if (lower.startsWith('video/')) return true;
  if (lower.startsWith('application/octet-stream')) return true;
  if (lower.startsWith('application/pdf')) return true;
  if (lower.startsWith('application/zip')) return true;
  return false;
};

const enabled = (rows: KeyValue[]): KeyValue[] => rows.filter((r) => r.enabled && r.key !== '');

const applyAuthToHeaders = (auth: Auth, headers: Record<string, string>): void => {
  switch (auth.type) {
    case 'bearer':
      if (auth.token) headers['authorization'] = `Bearer ${auth.token}`;
      break;
    case 'basic': {
      const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
      headers['authorization'] = `Basic ${encoded}`;
      break;
    }
    case 'api-key':
      if (auth.in === 'header' && auth.key) headers[auth.key.toLowerCase()] = auth.value;
      break;
    case 'none':
      break;
  }
};

const applyAuthToUrl = (auth: Auth, url: URL): void => {
  if (auth.type === 'api-key' && auth.in === 'query' && auth.key) {
    url.searchParams.set(auth.key, auth.value);
  }
};

const buildBodyAndContentType = (req: Request): { body?: string; contentType?: string } => {
  if (req.body.type === 'none') return {};
  if (req.body.type === 'json') return { body: req.body.content, contentType: 'application/json' };
  return { body: req.body.content, contentType: 'text/plain;charset=utf-8' };
};

const flattenHeaders = (raw: Record<string, string | string[] | undefined>): Header[] => {
  const out: Header[] = [];
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) out.push({ name, value: v });
    else out.push({ name, value });
  }
  return out;
};

const findHeader = (headers: Record<string, string | string[] | undefined>, name: string): string => {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== target) continue;
    if (v === undefined) return '';
    return Array.isArray(v) ? v[0] ?? '' : v;
  }
  return '';
};

export const execute = async (req: Request): Promise<RunResult> => {
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return { ok: false, kind: 'invalid-url', message: `Invalid URL: ${req.url}` };
  }

  for (const p of enabled(req.params)) {
    url.searchParams.append(p.key, p.value);
  }
  applyAuthToUrl(req.auth, url);

  const headers: Record<string, string> = {};
  for (const h of enabled(req.headers)) {
    headers[h.key.toLowerCase()] = h.value;
  }
  applyAuthToHeaders(req.auth, headers);

  const { body, contentType } = buildBodyAndContentType(req);
  if (body !== undefined && contentType && !headers['content-type']) {
    headers['content-type'] = contentType;
  }

  const start = performance.now();
  try {
    const resp = await undiciRequest(url.toString(), {
      method: req.method ?? 'GET',
      headers,
      body,
    });
    const text = await resp.body.text();
    const timeMs = Math.round(performance.now() - start);
    const ct = findHeader(resp.headers, 'content-type');
    const sizeBytes = Buffer.byteLength(text, 'utf8');
    return {
      ok: true,
      status: resp.statusCode,
      statusText: '',
      headers: flattenHeaders(resp.headers),
      body: text,
      isBinary: isBinaryContentType(ct),
      timeMs,
      sizeBytes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(message)) return { ok: false, kind: 'aborted', message };
    if (/timeout|ETIMEDOUT/i.test(message)) return { ok: false, kind: 'timeout', message };
    if (/CERT|TLS|SSL/i.test(message)) return { ok: false, kind: 'tls', message };
    return { ok: false, kind: 'network', message };
  }
};
```

- [ ] **Step 5: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- httpExecutor
```

Expected: 11 passed.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/main/httpExecutor.ts src/test/httpExecutor.test.ts
git commit -m "feat: httpExecutor with undici + auth + params + body support + tests"
```

---

### Task 3: Main — requestRunner

**Files:**
- Create: `src/main/requestRunner.ts`
- Create: `src/test/requestRunner.test.ts`

The runner: wraps `execute`, persists the result back into the request file via `requestStore.updateRequest`, and returns the `RunResult`. Tests mock both `execute` and `updateRequest` (they're unit tests of orchestration).

- [ ] **Step 1: Write failing test `src/test/requestRunner.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, RunResult } from '@/shared/types';

const makeRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: 'https://example.test',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('requestRunner.run', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('executes the request and persists lastResponse to the file', async () => {
    const goodResult: RunResult = {
      ok: true, status: 200, statusText: '',
      headers: [], body: 'hi',
      isBinary: false, timeMs: 1, sizeBytes: 2,
    };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(goodResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));

    const { run } = await import('@/main/requestRunner');
    const req = makeRequest();
    const r = await run('/p.req.json', req);
    expect(r).toEqual(goodResult);
    expect(updateRequest).toHaveBeenCalledTimes(1);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(goodResult);
    expect(written.url).toBe(req.url);
  });

  it('persists failed result too', async () => {
    const errResult: RunResult = { ok: false, kind: 'network', message: 'boom' };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(errResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));

    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest());
    expect(r).toEqual(errResult);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(errResult);
  });

  it('returns the run result even if the file write fails', async () => {
    const goodResult: RunResult = {
      ok: true, status: 200, statusText: '',
      headers: [], body: '', isBinary: false, timeMs: 1, sizeBytes: 0,
    };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(goodResult) }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: false, kind: 'fs', message: 'disk full' }),
    }));
    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest());
    expect(r).toEqual(goodResult);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestRunner
```

- [ ] **Step 3: Implement `src/main/requestRunner.ts`**

```ts
import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import type { Request, RunResult } from '@/shared/types';

export const run = async (path: string, request: Request): Promise<RunResult> => {
  const result = await execute(request);
  // Persist the result on the request file. We deliberately ignore write
  // failures here — the user already has the response in memory; surfacing
  // a disk error from a successful network call would be confusing.
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestRunner
```

Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/main/requestRunner.ts src/test/requestRunner.test.ts
git commit -m "feat: requestRunner orchestrates execute + persist lastResponse + tests"
```

---

### Task 4: IPC + preload + api types

**Files:**
- Modify: `src/main/ipc/projectStore.ts`
- Modify: `src/shared/api.ts`
- Modify: `src/preload.ts`

- [ ] **Step 1: Add handler in `src/main/ipc/projectStore.ts`**

Read the file. Add the import:

```ts
import { run as runRequest } from '@/main/requestRunner';
```

Inside `registerProjectStoreHandlers`, append:

```ts
ipcMain.handle('requests.send', (_e, path: string, request: Request) =>
  runRequest(path, request));
```

- [ ] **Step 2: Extend `src/shared/api.ts`**

Add `RunResult` to the import from `./types`, and add `send` to the `requests` namespace:

```ts
import type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  CrudErrorKind,
  NewRequestInput,
  Request,
  RunResult,
} from './types';
```

```ts
  requests: {
    create: (parentPath: string, input: NewRequestInput) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
    read: (path: string) => Promise<ReadRequestResult>;
    update: (path: string, request: Request) => Promise<UpdateRequestResult>;
    send: (path: string, request: Request) => Promise<RunResult>;
  };
```

Re-export `RunResult` at the bottom alongside the existing exports.

- [ ] **Step 3: Bridge in `src/preload.ts`**

Inside the `requests` block:

```ts
send: (path, request) => ipcRenderer.invoke('requests.send', path, request),
```

- [ ] **Step 4: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/main/ipc/projectStore.ts src/shared/api.ts src/preload.ts
git commit -m "feat: requests.send IPC + preload bridge + api type"
```

---

### Task 5: tabsStore — response state + send action

**Files:**
- Modify: `src/renderer/state/tabsStore.ts`
- Modify: `src/test/tabsStore.test.ts`

- [ ] **Step 1: Update `src/renderer/state/tabsStore.ts`**

Replace it with:

```ts
import { create } from 'zustand';
import { api } from '@/renderer/lib/api';
import type { Request, RunResult } from '@/shared/types';

export interface Tab {
  path: string;
  draft: Request;
  saved: Request;
  dirty: boolean;
  response: RunResult | null;
  sending: boolean;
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
  send: (path: string) => Promise<RunResult | null>;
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
      tabs: [
        ...get().tabs,
        {
          path,
          draft: request,
          saved: request,
          dirty: false,
          response: request.lastResponse ?? null,
          sending: false,
        },
      ],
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
    if (!r.ok) return;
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

  send: async (path) => {
    const tab = get().tabs.find((t) => t.path === path);
    if (!tab) return null;
    cancelTimer(path);
    set({
      tabs: get().tabs.map((t) =>
        t.path === path ? { ...t, sending: true } : t,
      ),
    });
    const result = await api.requests.send(path, tab.draft);
    set({
      tabs: get().tabs.map((t) => {
        if (t.path !== path) return t;
        const updatedDraft = { ...t.draft, lastResponse: result };
        return {
          ...t,
          draft: updatedDraft,
          saved: updatedDraft,
          dirty: false,
          response: result,
          sending: false,
        };
      }),
    });
    return result;
  },
}));
```

- [ ] **Step 2: Add tests for `send` to `src/test/tabsStore.test.ts`**

Read the existing file. Inside the existing `describe('tabsStore', ...)` block, add:

```ts
  it('send() calls api.requests.send with current draft and stores response', async () => {
    const sendApi = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '',
      headers: [], body: 'ok',
      isBinary: false, timeMs: 1, sizeBytes: 2,
    });
    const update = vi.fn();
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: { getSavedPath: vi.fn(), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn() },
        projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        folders: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: {
          create: vi.fn(), rename: vi.fn(), delete: vi.fn(),
          read: vi.fn().mockResolvedValue({ ok: true, request: makeRequest({ id: '/a.req.json' }) }),
          update,
          send: sendApi,
        },
      },
      writable: true, configurable: true,
    });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    const result = await useTabsStore.getState().send('/a.req.json');
    expect(result?.ok).toBe(true);
    expect(sendApi).toHaveBeenCalledTimes(1);
    const sentRequest = sendApi.mock.calls[0][1] as Request;
    expect(sentRequest.url).toBe('https://e.com');
    const tab = useTabsStore.getState().tabs[0];
    expect(tab.response?.ok).toBe(true);
    expect(tab.dirty).toBe(false);
    expect(tab.sending).toBe(false);
  });

  it('send() cancels pending auto-save', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue({ ok: true, path: '/a.req.json' });
    const sendApi = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '',
      headers: [], body: '', isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: { getSavedPath: vi.fn(), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn() },
        projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        folders: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: {
          create: vi.fn(), rename: vi.fn(), delete: vi.fn(),
          read: vi.fn().mockResolvedValue({ ok: true, request: makeRequest({ id: '/a.req.json' }) }),
          update,
          send: sendApi,
        },
      },
      writable: true, configurable: true,
    });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    useTabsStore.getState().update('/a.req.json', { url: 'https://e.com' });
    // Fire send before the auto-save debounce expires
    await useTabsStore.getState().send('/a.req.json');
    await vi.advanceTimersByTimeAsync(1000);
    expect(update).not.toHaveBeenCalled();
    expect(sendApi).toHaveBeenCalledTimes(1);
  });

  it('open() restores response from request.lastResponse', async () => {
    const lastResp = {
      ok: true as const, status: 200, statusText: '',
      headers: [], body: 'cached', isBinary: false, timeMs: 1, sizeBytes: 6,
    };
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn(),
        workspace: { getSavedPath: vi.fn(), pickAndOpen: vi.fn(), openByPath: vi.fn(), forget: vi.fn() },
        projects: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        folders: { create: vi.fn(), rename: vi.fn(), delete: vi.fn() },
        requests: {
          create: vi.fn(), rename: vi.fn(), delete: vi.fn(),
          read: vi.fn().mockResolvedValue({
            ok: true,
            request: makeRequest({ id: '/a.req.json', lastResponse: lastResp }),
          }),
          update: vi.fn(),
          send: vi.fn(),
        },
      },
      writable: true, configurable: true,
    });
    const { useTabsStore } = await import('@/renderer/state/tabsStore');
    await useTabsStore.getState().open('/a.req.json');
    expect(useTabsStore.getState().tabs[0].response).toEqual(lastResp);
  });
```

If the `installApi` helper at the top is now insufficient because the API surface grew, you can either keep using `Object.defineProperty` directly (as above) or extend `installApi` to include `send: vi.fn().mockResolvedValue({ ok: true, ... })` by default — your call.

- [ ] **Step 3: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- tabsStore
```

Expected: 14+ tests pass.

- [ ] **Step 4: Run full suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test 2>&1 | tail -5
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/tabsStore.ts src/test/tabsStore.test.ts
git commit -m "feat: tabsStore.send + per-tab response/sending state"
```

---

### Task 6: ResponseViewer component

**Files:**
- Create: `src/renderer/components/ResponseViewer.tsx`

- [ ] **Step 1: Create the file**

```tsx
import { useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { useTabsStore } from '@/renderer/state/tabsStore';
import type { Header, RunResult } from '@/shared/types';
import { cn } from '@/renderer/lib/cn';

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
  const { pretty, isJson } = tryPrettyJson(result.body);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-xs">
        <CheckCircle2 className={`h-3.5 w-3.5 ${colorForStatus(result.status)}`} />
        <span className={`font-mono font-semibold ${colorForStatus(result.status)}`}>
          {result.status} {result.statusText}
        </span>
        <span className="text-muted-foreground">{result.timeMs} ms</span>
        <span className="text-muted-foreground">{formatSize(result.sizeBytes)}</span>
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

- [ ] **Step 2: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/ResponseViewer.tsx
git commit -m "feat: ResponseViewer with status / time / size header and Body/Headers tabs"
```

---

### Task 7: Send button + AppShell wiring

**Files:**
- Modify: `src/renderer/components/RequestEditor.tsx` — add Send button next to UrlBar
- Modify: `src/renderer/components/AppShell.tsx` — replace response placeholder with ResponseViewer

- [ ] **Step 1: Update `src/renderer/components/RequestEditor.tsx`**

Read the file. Add a Send button between the URL bar and the section tabs. Update imports to include `Send` icon and use `tabsStore.send`. The relevant changes:

1. Add `Send` from lucide-react.
2. Pull `send` and `sending` from the tab/store.
3. Wrap the URL bar + Send in a flex container.

Replace the whole component with:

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
  const setPatch = (patch: Partial<Request>) => update(tab.path, patch);
  const handleSend = () => { void send(tab.path); };

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex gap-2">
        <div className="flex-1">
          <UrlBar
            method={r.method ?? 'GET'}
            url={r.url}
            onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
            onUrlChange={(u) => setPatch({ url: u })}
          />
        </div>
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

- [ ] **Step 2: Update `src/renderer/components/AppShell.tsx`**

Replace the response-pane `<section>` content. Add `import { ResponseViewer } from './ResponseViewer';` at the top. Then change the bottom panel:

```tsx
<Panel defaultSize={50} minSize={20}>
  <section data-testid="app-response" className="h-full">
    <ResponseViewer />
  </section>
</Panel>
```

- [ ] **Step 3: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5 && npm run lint 2>&1 | tail -5
```

Expected: 0 errors, all tests pass, lint clean.

- [ ] **Step 4: Renderer build sanity**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/RequestEditor.tsx src/renderer/components/AppShell.tsx
git commit -m "feat: Send button next to URL bar + ResponseViewer in response pane"
```

---

### Task 8: Boot verification

**Files:** none (manual).

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Manual checklist**

Use a known public testing endpoint like `https://httpbin.org/get`, `https://httpbin.org/post`, or `https://jsonplaceholder.typicode.com/todos/1`.

1. **Open** an existing request from the sidebar (or create a new GET request).
2. **Type a URL** like `https://httpbin.org/get` → wait for auto-save (dirty dot disappears).
3. **Click Send.** The button shows "Sending…", the response panel shows a spinner. After ~1s, the response loads.
4. **Status header** should show e.g. `200` in green, time, size.
5. **Body view** shows pretty-printed JSON.
6. **Headers tab** lists the response headers (content-type, server, etc.).
7. **POST with JSON body**: change method to POST, URL to `https://httpbin.org/post`, Body → JSON → `{"hello":"world"}`. Send. The response should echo your body in the `json` field.
8. **Header**: add `X-Trace: test1` in Headers tab. Resend. Response's `headers` echo should include `X-Trace`.
9. **Bearer auth**: Auth → Bearer → token = `mytoken`. Resend. Response echoes `Authorization: Bearer mytoken`.
10. **Failed request**: change URL to `https://this-domain-does-not-exist-123.test`. Click Send. Response panel shows red `network` error with message.
11. **Persistence**: send a successful request. Quit the app. Relaunch. Reopen the same request. The response panel should immediately show the previous response (no Send needed).
12. **Switch tabs**: open multiple requests. Each has its own response state. Switching tabs shows the right response.

If anything fails, capture the error.

- [ ] **Step 3: Commit any fixes**

If you needed to adjust anything during the smoke test, commit the changes.

---

## Definition of Done for Phase 5

- Send button executes the request via main; response renders in the bottom pane.
- Auth (bearer / basic / api-key) and headers/params/body all flow through to the wire.
- Errors render as a clear failure state (no exceptions visible to the user).
- `lastResponse` persists to disk; reopening a request shows the prior response.
- All tests pass: previous phases (83) + httpExecutor (11) + requestRunner (3) + tabsStore additions (3) = 100+ total.
- `npx tsc --noEmit` passes.
- `npm run lint` passes.
- All changes committed to `develop`.

## Out of Scope (next phases)

- **Phase 6:** Environments, variable resolution, env panel, env switcher.
- **Phase 7:** OAuth 2.0 (deferred).
- **Phase 8:** GraphQL editor.
- **Phase 9:** Polish, file watcher, error boundaries, keyboard shortcuts.
