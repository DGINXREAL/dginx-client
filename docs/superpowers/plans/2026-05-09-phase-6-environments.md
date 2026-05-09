# Phase 6: Environments & Variable Resolution — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each project holds named environments (`dev`, `prod`, …), each with key/value variables. The user picks an active environment; when they Send, every `{{var}}` reference in URL, headers, params, body, and auth gets resolved against that environment. Unresolved references stop the send with a clear error before any network call.

**Architecture:** Main gains an `environmentStore` (read / update / create / rename / delete env files) and a pure `variableResolver` (finds and substitutes `{{name}}`). `requestRunner` is the integration point: it resolves the request against env vars before handing it to `httpExecutor`. Renderer gets an `envStore` that tracks the active env name globally; project paths are computed from the request's file path. UI: a small EnvSelector dropdown next to Send, an EnvPanel dialog for editing variables, and a "New environment" entry in the project's "+" menu.

**Tech Stack:** Same as Phase 5. New libraries: none.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

**Out of scope:**
- Encrypted secrets / OS keychain — v2.
- Hover preview of resolved values in the URL bar — polish, later.
- File watching of env changes — later.
- Inheritance / global env vars — not in spec.

---

## File Structure

**Created:**

```
src/
├── main/
│   ├── environmentStore.ts                 (NEW) read/update/create/rename/delete env files
│   └── variableResolver.ts                 (NEW) pure {{var}} substitution
├── renderer/
│   ├── components/
│   │   ├── EnvSelector.tsx                 (NEW) active-env dropdown
│   │   └── dialogs/
│   │       ├── EditEnvironmentDialog.tsx   (NEW) edit env vars
│   │       └── NewEnvironmentDialog.tsx    (NEW)
│   └── state/
│       └── envStore.ts                     (NEW) active env name
└── test/
    ├── environmentStore.test.ts            (NEW)
    └── variableResolver.test.ts            (NEW)
```

**Modified:**

- `src/shared/types.ts` — `Environment` (full shape with `variables`), refine `RunErrorKind` to include `unresolved-variable`.
- `src/main/requestRunner.ts` — load env vars, resolve, then execute.
- `src/main/ipc/projectStore.ts` — add 5 environment handlers + change `requests.send` signature.
- `src/shared/api.ts` — add `environments` namespace; update `requests.send` signature.
- `src/preload.ts` — bridge new methods + updated send.
- `src/renderer/state/tabsStore.ts` — `send` now takes a `workspacePath` so it can compute `projectPath`, plus active env name from `envStore`.
- `src/renderer/components/RequestEditor.tsx` — render `<EnvSelector />` next to Send.
- `src/renderer/components/Tree.tsx` — `ProjectNode`'s "+" menu gets a "New environment" item; `envs` chip becomes clickable to open the edit dialog.

---

## Design Notes

**Why env state lives in the renderer (only the active *name*) and env vars on disk.** Variables are persistent state — they belong on disk in `environments/*.env.json`. The active env name is ephemeral UI state — what's currently selected. Storing the name in `envStore` (no persistence) means we don't have to coordinate writes for a UI affordance. We can persist "last active env" later if the user asks; it's an additive change.

**Active env is global, not per-project.** A user with `dev` envs in three projects switches them all together when they pick `dev`. If a project doesn't have a matching env, the request sends without substitution and any `{{var}}` reference that's still in the request fails the unresolved-variable check. This is simpler than per-project active env and matches typical workflow ("I'm working on dev").

**Where projects are computed from paths.** A request file lives at `<workspace>/<project>/.../*.req.json`. The renderer's `workspaceStore` has the full `Workspace` tree; we find the project whose path is a prefix of the request path. This avoids carrying redundant state.

**Strict unresolved-variable handling.** If `{{anything}}` remains after resolution, send fails with `{ ok: false, kind: 'unresolved-variable', message: 'Unknown variable: foo' }`. No network call. The response pane renders the error state we already built in Phase 5 — `RunErrorKind` just gets the new variant.

**The resolver is pure.** It walks the `Request` shape, substitutes strings field-by-field, and returns either a fully-resolved `Request` or a list of missing variable names. Tests are trivially comprehensive: hand it variants and assert.

**Env file format.** `{ "name": "dev", "variables": { "baseUrl": "https://...", "token": "..." } }` — already established by the scanner. The new code reads / writes this verbatim.

---

### Task 1: Shared types — Environment + RunErrorKind

**Files:** Modify `src/shared/types.ts`

- [ ] **Step 1: Append the full `Environment` shape and refine `RunErrorKind`**

```ts
export interface Environment {
  name: string;
  variables: Record<string, string>;
}
```

Then change the existing `RunErrorKind` union to include `'unresolved-variable'`:

```ts
export type RunErrorKind =
  | 'network' | 'timeout' | 'invalid-url' | 'tls' | 'aborted' | 'unresolved-variable' | 'unknown';
```

(Read the file first, find the existing union, edit only that line.)

- [ ] **Step 2: Type check + tests**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

Expected: 0 errors, 100 tests pass.

- [ ] **Step 3: Commit**

```bash
git add src/shared/types.ts
git commit -m "feat: shared Environment type; RunErrorKind gains unresolved-variable"
```

---

### Task 2: variableResolver + tests

**Files:**
- Create: `src/main/variableResolver.ts`
- Create: `src/test/variableResolver.test.ts`

TDD.

- [ ] **Step 1: Write failing test `src/test/variableResolver.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Request } from '@/shared/types';

const baseRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: '',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('resolveString', () => {
  it('returns the string unchanged when no placeholders are present', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('hello', {});
    expect(r).toEqual({ ok: true, value: 'hello' });
  });

  it('substitutes {{var}} from the env map', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{base}}/path', { base: 'https://api.example.com' });
    expect(r).toEqual({ ok: true, value: 'https://api.example.com/path' });
  });

  it('substitutes multiple variables', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}-{{b}}-{{a}}', { a: 'x', b: 'y' });
    expect(r).toEqual({ ok: true, value: 'x-y-x' });
  });

  it('reports missing variables', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}/{{b}}', { a: '1' });
    expect(r).toEqual({ ok: false, missing: ['b'] });
  });

  it('reports each missing variable once', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}/{{a}}', {});
    expect(r).toEqual({ ok: false, missing: ['a'] });
  });

  it('treats whitespace inside {{ }} as part of the name (no trim)', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    // Variables with spaces aren't supported; the regex only matches \w+
    const r = resolveString('{{ a }}', { a: '1' });
    // Since '\w+' doesn't match spaces, this string has no recognized variables
    expect(r).toEqual({ ok: true, value: '{{ a }}' });
  });
});

describe('resolveRequest', () => {
  it('resolves URL', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({ url: '{{base}}/x' }),
      { base: 'https://e.com' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.url).toBe('https://e.com/x');
  });

  it('resolves enabled params and headers', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        params: [{ key: 'q', value: '{{q}}', enabled: true }],
        headers: [{ key: 'X-{{h}}', value: 'v', enabled: true }],
      }),
      { q: 'hello', h: 'TraceId' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.params[0].value).toBe('hello');
    expect(r.resolved.headers[0].key).toBe('X-TraceId');
  });

  it('resolves bearer auth token', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({ url: 'https://e.com', auth: { type: 'bearer', token: '{{t}}' } }),
      { t: 'secret' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'bearer', token: 'secret' });
  });

  it('resolves basic auth username/password', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        auth: { type: 'basic', username: '{{u}}', password: '{{p}}' },
      }),
      { u: 'user', p: 'pw' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'basic', username: 'user', password: 'pw' });
  });

  it('resolves api-key key/value', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        auth: { type: 'api-key', key: '{{k}}', value: '{{v}}', in: 'header' },
      }),
      { k: 'X-Key', v: 'val' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'api-key', key: 'X-Key', value: 'val', in: 'header' });
  });

  it('resolves body content', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        body: { type: 'json', content: '{"name":"{{n}}"}' },
      }),
      { n: 'alice' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.body).toEqual({ type: 'json', content: '{"name":"alice"}' });
  });

  it('returns missing list when any variable is unresolved', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: '{{base}}/{{path}}',
        headers: [{ key: 'X-Trace', value: '{{t}}', enabled: true }],
      }),
      { base: 'https://e.com' },
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.missing.sort()).toEqual(['path', 't']);
  });

  it('does not resolve disabled params and headers', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        params: [{ key: 'q', value: '{{missing}}', enabled: false }],
      }),
      {},
    );
    expect(r.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- variableResolver
```

- [ ] **Step 3: Implement `src/main/variableResolver.ts`**

```ts
import type { Auth, Body, KeyValue, Request } from '@/shared/types';

export type StringResolution =
  | { ok: true; value: string }
  | { ok: false; missing: string[] };

export type RequestResolution =
  | { ok: true; resolved: Request }
  | { ok: false; missing: string[] };

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

export const resolveString = (template: string, vars: Record<string, string>): StringResolution => {
  const missing = new Set<string>();
  const value = template.replace(PLACEHOLDER, (_, name: string) => {
    if (name in vars) return vars[name];
    missing.add(name);
    return `{{${name}}}`;
  });
  if (missing.size > 0) return { ok: false, missing: Array.from(missing) };
  return { ok: true, value };
};

interface Acc {
  missing: Set<string>;
}

const resolveOrCollect = (template: string, vars: Record<string, string>, acc: Acc): string => {
  const r = resolveString(template, vars);
  if (r.ok) return r.value;
  for (const m of r.missing) acc.missing.add(m);
  return template;
};

const resolveKeyValue = (rows: KeyValue[], vars: Record<string, string>, acc: Acc): KeyValue[] =>
  rows.map((row) => {
    if (!row.enabled) return row;
    return {
      ...row,
      key: resolveOrCollect(row.key, vars, acc),
      value: resolveOrCollect(row.value, vars, acc),
    };
  });

const resolveAuth = (auth: Auth, vars: Record<string, string>, acc: Acc): Auth => {
  switch (auth.type) {
    case 'none': return auth;
    case 'bearer':
      return { type: 'bearer', token: resolveOrCollect(auth.token, vars, acc) };
    case 'basic':
      return {
        type: 'basic',
        username: resolveOrCollect(auth.username, vars, acc),
        password: resolveOrCollect(auth.password, vars, acc),
      };
    case 'api-key':
      return {
        type: 'api-key',
        key: resolveOrCollect(auth.key, vars, acc),
        value: resolveOrCollect(auth.value, vars, acc),
        in: auth.in,
      };
  }
};

const resolveBody = (body: Body, vars: Record<string, string>, acc: Acc): Body => {
  switch (body.type) {
    case 'none': return body;
    case 'json':
    case 'text':
      return { type: body.type, content: resolveOrCollect(body.content, vars, acc) };
  }
};

export const resolveRequest = (req: Request, vars: Record<string, string>): RequestResolution => {
  const acc: Acc = { missing: new Set() };
  const resolved: Request = {
    ...req,
    url: resolveOrCollect(req.url, vars, acc),
    params: resolveKeyValue(req.params, vars, acc),
    headers: resolveKeyValue(req.headers, vars, acc),
    auth: resolveAuth(req.auth, vars, acc),
    body: resolveBody(req.body, vars, acc),
  };
  if (acc.missing.size > 0) return { ok: false, missing: Array.from(acc.missing) };
  return { ok: true, resolved };
};
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- variableResolver
```

Expected: 13 passed.

- [ ] **Step 5: Commit**

```bash
git add src/main/variableResolver.ts src/test/variableResolver.test.ts
git commit -m "feat: variableResolver — pure {{var}} substitution for Request shape + tests"
```

---

### Task 3: environmentStore + tests + integration with requestRunner

**Files:**
- Create: `src/main/environmentStore.ts`
- Create: `src/test/environmentStore.test.ts`
- Modify: `src/main/requestRunner.ts`
- Modify: `src/test/requestRunner.test.ts`

`environmentStore` mirrors `requestStore` for environment files: full read, full update (overwrite), plus `create` / `rename` / `delete` helpers. We follow the same slug pattern (`dev` slug = `dev` filename = `dev.env.json`).

- [ ] **Step 1: Write failing test `src/test/environmentStore.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('environmentStore', () => {
  let project: string;

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'dginx-env-'));
    return () => rmSync(project, { recursive: true, force: true });
  });

  describe('readEnvironment', () => {
    it('reads name and variables', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(
        join(project, 'environments', 'dev.env.json'),
        JSON.stringify({ name: 'dev', variables: { a: '1', b: '2' } }),
      );
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'dev.env.json'));
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.environment).toEqual({ name: 'dev', variables: { a: '1', b: '2' } });
    });

    it('returns not-found for missing file', async () => {
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'nope.env.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });

    it('returns fs error for corrupt JSON', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'x.env.json'), 'not json');
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'x.env.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('fs');
    });

    it('coerces missing variables to empty object', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'x.env.json'), JSON.stringify({ name: 'x' }));
      const { readEnvironment } = await import('@/main/environmentStore');
      const r = await readEnvironment(join(project, 'environments', 'x.env.json'));
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.environment.variables).toEqual({});
    });
  });

  describe('updateEnvironment', () => {
    it('writes the env to disk', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), JSON.stringify({ name: 'dev', variables: {} }));
      const { updateEnvironment } = await import('@/main/environmentStore');
      const r = await updateEnvironment(
        join(project, 'environments', 'dev.env.json'),
        { name: 'dev', variables: { x: '1' } },
      );
      expect(r.ok).toBe(true);
      const file = JSON.parse(readFileSync(join(project, 'environments', 'dev.env.json'), 'utf8'));
      expect(file).toEqual({ name: 'dev', variables: { x: '1' } });
    });
  });

  describe('createEnvironment', () => {
    it('creates the environments directory and the env file', async () => {
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, 'dev');
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(true);
      const file = JSON.parse(readFileSync(r.path, 'utf8'));
      expect(file.name).toBe('dev');
      expect(file.variables).toEqual({});
    });

    it('rejects empty names', async () => {
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, '   ');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('invalid-name');
    });

    it('rejects collision', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      const { createEnvironment } = await import('@/main/environmentStore');
      const r = await createEnvironment(project, 'dev');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('exists');
    });
  });

  describe('renameEnvironment', () => {
    it('renames the file and updates the name field', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), JSON.stringify({ name: 'dev', variables: {} }));
      const { renameEnvironment } = await import('@/main/environmentStore');
      const r = await renameEnvironment(join(project, 'environments', 'dev.env.json'), 'staging');
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(existsSync(join(project, 'environments', 'staging.env.json'))).toBe(true);
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(false);
      const file = JSON.parse(readFileSync(r.path, 'utf8'));
      expect(file.name).toBe('staging');
    });

    it('rejects when target slug already exists', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      writeFileSync(join(project, 'environments', 'staging.env.json'), '{}');
      const { renameEnvironment } = await import('@/main/environmentStore');
      const r = await renameEnvironment(join(project, 'environments', 'dev.env.json'), 'staging');
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('exists');
    });
  });

  describe('deleteEnvironment', () => {
    it('removes the file', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(join(project, 'environments', 'dev.env.json'), '{}');
      const { deleteEnvironment } = await import('@/main/environmentStore');
      const r = await deleteEnvironment(join(project, 'environments', 'dev.env.json'));
      expect(r.ok).toBe(true);
      expect(existsSync(join(project, 'environments', 'dev.env.json'))).toBe(false);
    });
  });

  describe('loadEnvVars', () => {
    it('returns vars when env exists', async () => {
      mkdirSync(join(project, 'environments'));
      writeFileSync(
        join(project, 'environments', 'dev.env.json'),
        JSON.stringify({ name: 'dev', variables: { a: '1' } }),
      );
      const { loadEnvVars } = await import('@/main/environmentStore');
      const vars = await loadEnvVars(project, 'dev');
      expect(vars).toEqual({ a: '1' });
    });

    it('returns empty object when env does not exist', async () => {
      const { loadEnvVars } = await import('@/main/environmentStore');
      const vars = await loadEnvVars(project, 'missing');
      expect(vars).toEqual({});
    });
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- environmentStore
```

- [ ] **Step 3: Implement `src/main/environmentStore.ts`**

```ts
import { mkdir, readFile, writeFile, rename, rm, access } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import type { CrudResult, Environment, CrudErrorKind } from '@/shared/types';

const ENV_DIR = 'environments';
const ENV_SUFFIX = '.env.json';

export type ReadEnvResult =
  | { ok: true; environment: Environment }
  | { ok: false; kind: CrudErrorKind; message: string };

const slugify = (raw: string): string =>
  raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

const errorFromException = (
  err: unknown,
): { kind: 'fs' | 'not-found' | 'permission'; message: string } => {
  const message = err instanceof Error ? err.message : String(err);
  if (/ENOENT/.test(message)) return { kind: 'not-found', message };
  if (/EACCES|EPERM/.test(message)) return { kind: 'permission', message };
  return { kind: 'fs', message };
};

const coerceEnvironment = (raw: unknown): Environment => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name : '';
  const rawVars = typeof r.variables === 'object' && r.variables !== null
    ? (r.variables as Record<string, unknown>) : {};
  const variables: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawVars)) {
    if (typeof v === 'string') variables[k] = v;
  }
  return { name, variables };
};

export const readEnvironment = async (path: string): Promise<ReadEnvResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    const raw = await readFile(path, 'utf8');
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      return { ok: false, kind: 'fs', message: `Invalid JSON: ${m}` };
    }
    return { ok: true, environment: coerceEnvironment(parsed) };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const updateEnvironment = async (path: string, env: Environment): Promise<CrudResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await writeFile(path, JSON.stringify(env, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const createEnvironment = async (projectPath: string, name: string): Promise<CrudResult> => {
  if (name.trim() === '') return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const slug = slugify(name);
  if (!slug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters' };
  const dir = join(projectPath, ENV_DIR);
  const path = join(dir, `${slug}${ENV_SUFFIX}`);
  if (await exists(path)) {
    return { ok: false, kind: 'exists', message: `An environment named "${slug}" already exists` };
  }
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path, JSON.stringify({ name, variables: {} }, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const renameEnvironment = async (path: string, newName: string): Promise<CrudResult> => {
  if (newName.trim() === '') return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const newSlug = slugify(newName);
  if (!newSlug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters' };
  const parent = dirname(path);
  const currentBase = basename(path, ENV_SUFFIX);
  try {
    let finalPath = path;
    if (currentBase !== newSlug) {
      const target = join(parent, `${newSlug}${ENV_SUFFIX}`);
      if (await exists(target)) {
        return { ok: false, kind: 'exists', message: `An environment named "${newSlug}" already exists` };
      }
      await rename(path, target);
      finalPath = target;
    }
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(await readFile(finalPath, 'utf8')) as Record<string, unknown>; }
    catch { body = {}; }
    body.name = newName;
    if (body.variables === undefined) body.variables = {};
    await writeFile(finalPath, JSON.stringify(body, null, 2), 'utf8');
    return { ok: true, path: finalPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const deleteEnvironment = async (path: string): Promise<CrudResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await rm(path);
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const loadEnvVars = async (projectPath: string, envName: string): Promise<Record<string, string>> => {
  const slug = slugify(envName);
  if (!slug) return {};
  const path = join(projectPath, ENV_DIR, `${slug}${ENV_SUFFIX}`);
  const r = await readEnvironment(path);
  if (!r.ok) return {};
  return r.environment.variables;
};
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- environmentStore
```

Expected: 11 passed.

- [ ] **Step 5: Update `src/main/requestRunner.ts` and `src/test/requestRunner.test.ts`**

The runner now accepts an optional `projectPath` + `envName` and resolves variables before executing.

Replace `src/main/requestRunner.ts`:

```ts
import { execute } from '@/main/httpExecutor';
import { updateRequest } from '@/main/requestStore';
import { loadEnvVars } from '@/main/environmentStore';
import { resolveRequest } from '@/main/variableResolver';
import type { Request, RunResult } from '@/shared/types';

export const run = async (
  path: string,
  request: Request,
  projectPath: string | null,
  envName: string | null,
): Promise<RunResult> => {
  let resolved = request;
  if (projectPath && envName) {
    const vars = await loadEnvVars(projectPath, envName);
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
    resolved = r.resolved;
  } else if (envName === null && /\{\{(\w+)\}\}/.test(JSON.stringify(request))) {
    // No env active but variables are present in the request; treat as unresolved.
    const r = resolveRequest(request, {});
    if (!r.ok) {
      const result: RunResult = {
        ok: false,
        kind: 'unresolved-variable',
        message: `Unresolved variable${r.missing.length > 1 ? 's' : ''}: ${r.missing.join(', ')} (no environment selected)`,
      };
      await updateRequest(path, { ...request, lastResponse: result });
      return result;
    }
  }
  const result = await execute(resolved);
  // We persist the original (unresolved) request with the result, not the resolved
  // copy, so the user keeps their {{var}} references in the file.
  await updateRequest(path, { ...request, lastResponse: result });
  return result;
};
```

Update `src/test/requestRunner.test.ts` — read the file first. The existing tests pass `(path, request)`. Update each call to `run(...)` to pass `null, null` for the new args, and add a few new tests. Replace the whole file:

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
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const req = makeRequest();
    const r = await run('/p.req.json', req, null, null);
    expect(r).toEqual(goodResult);
    expect(updateRequest).toHaveBeenCalledTimes(1);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(goodResult);
  });

  it('persists failed result too', async () => {
    const errResult: RunResult = { ok: false, kind: 'network', message: 'boom' };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(errResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest(), null, null);
    expect(r).toEqual(errResult);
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
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));
    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest(), null, null);
    expect(r).toEqual(goodResult);
  });

  it('resolves variables before executing when env is active', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '', headers: [], body: '',
      isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({ base: 'https://e.com' }),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    await run('/p.req.json', req, '/ws/proj', 'dev');
    expect(execute).toHaveBeenCalledTimes(1);
    expect((execute.mock.calls[0][0] as Request).url).toBe('https://e.com/x');
  });

  it('returns unresolved-variable error when a placeholder is missing', async () => {
    const execute = vi.fn();
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({}),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    const r = await run('/p.req.json', req, '/ws/proj', 'dev');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('unresolved-variable');
    expect(r.message).toContain('base');
    expect(execute).not.toHaveBeenCalled();
    // Still persists the unresolved error as lastResponse
    const written = updateRequest.mock.calls[0][1] as Request;
    expect((written.lastResponse as RunResult).ok).toBe(false);
  });

  it('persists the original (unresolved) request, not the resolved copy', async () => {
    vi.doMock('@/main/httpExecutor', () => ({
      execute: vi.fn().mockResolvedValue({
        ok: true, status: 200, statusText: '', headers: [], body: '',
        isBinary: false, timeMs: 1, sizeBytes: 0,
      }),
    }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({ base: 'https://e.com' }),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    await run('/p.req.json', req, '/ws/proj', 'dev');
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.url).toBe('{{base}}/x'); // unresolved
  });
});
```

- [ ] **Step 6: Run tests**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- requestRunner environmentStore variableResolver
```

Expected: 11 (env) + 13 (var) + 6 (runner) = 30 tests pass.

- [ ] **Step 7: Run full suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test 2>&1 | tail -5
```

Expected: previous 100 + 11 + 13 + 3 (new in runner) = 127 (the existing 3 runner tests get extended by 3 new ones).

- [ ] **Step 8: Commit**

```bash
git add src/main/environmentStore.ts src/main/requestRunner.ts src/test/environmentStore.test.ts src/test/requestRunner.test.ts
git commit -m "feat: environmentStore + variableResolver wired into requestRunner"
```

---

### Task 4: IPC + preload + api types

**Files:**
- Modify: `src/main/ipc/projectStore.ts` — add 5 env handlers; update `requests.send` signature.
- Modify: `src/shared/api.ts` — `environments` namespace; updated send signature.
- Modify: `src/preload.ts` — bridge.

- [ ] **Step 1: Update `src/main/ipc/projectStore.ts`**

Read it. Add imports:

```ts
import {
  readEnvironment, updateEnvironment,
  createEnvironment, renameEnvironment, deleteEnvironment,
} from '@/main/environmentStore';
import type { Environment } from '@/shared/types';
```

Inside `registerProjectStoreHandlers`, append:

```ts
ipcMain.handle('environments.read', (_e, path: string) => readEnvironment(path));
ipcMain.handle('environments.update', (_e, path: string, env: Environment) => updateEnvironment(path, env));
ipcMain.handle('environments.create', (_e, projectPath: string, name: string) => createEnvironment(projectPath, name));
ipcMain.handle('environments.rename', (_e, path: string, newName: string) => renameEnvironment(path, newName));
ipcMain.handle('environments.delete', (_e, path: string) => deleteEnvironment(path));
```

Change the existing `requests.send` handler to also accept `projectPath` and `envName`:

```ts
ipcMain.handle('requests.send', (_e, path: string, request: Request, projectPath: string | null, envName: string | null) =>
  runRequest(path, request, projectPath, envName));
```

- [ ] **Step 2: Update `src/shared/api.ts`**

Add to the imports:

```ts
import type { ..., Environment } from './types';
```

Add `ReadEnvResult` type:

```ts
export type ReadEnvResult =
  | { ok: true; environment: Environment }
  | { ok: false; kind: CrudErrorKind; message: string };
```

Add the `environments` namespace inside `DginxApi`:

```ts
  environments: {
    read: (path: string) => Promise<ReadEnvResult>;
    update: (path: string, env: Environment) => Promise<CrudResult>;
    create: (projectPath: string, name: string) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
  };
```

Update `requests.send` signature:

```ts
    send: (path: string, request: Request, projectPath: string | null, envName: string | null) => Promise<RunResult>;
```

Re-export `Environment` at the bottom.

- [ ] **Step 3: Update `src/preload.ts`**

Add `environments` namespace inside the api object:

```ts
environments: {
  read: (path) => ipcRenderer.invoke('environments.read', path),
  update: (path, env) => ipcRenderer.invoke('environments.update', path, env),
  create: (projectPath, name) => ipcRenderer.invoke('environments.create', projectPath, name),
  rename: (path, newName) => ipcRenderer.invoke('environments.rename', path, newName),
  delete: (path) => ipcRenderer.invoke('environments.delete', path),
},
```

Update `send`:

```ts
send: (path, request, projectPath, envName) => ipcRenderer.invoke('requests.send', path, request, projectPath, envName),
```

- [ ] **Step 4: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

If `tabsStore.test.ts` fails because mocked `send` now expects 4 args — update those mocks: instead of `send: vi.fn().mockResolvedValue(...)`, the calls now pass 4 args; the existing mocks return values regardless of arity, so test assertions on `mock.calls[0][1]` still work but the index might shift. Check the test and fix any breaks.

Likely breakage: in `tabsStore.test.ts`, assertions like `sendApi.mock.calls[0][1] as Request` — index 1 still refers to the request. Args are `(path, request, projectPath, envName)`. So index 1 is still `request`. Should still work.

But the `send` IPC signature changed; `tabsStore.send` will need to pass 4 args. That's Task 5. For now in Task 4: the existing tests pass because the mocked `requests.send` is called with whatever args `tabsStore.send` chooses to pass. Since we haven't updated `tabsStore.send` yet, it still passes 2 args — that's fine for the mock.

- [ ] **Step 5: Commit**

```bash
git add src/main/ipc/projectStore.ts src/shared/api.ts src/preload.ts
git commit -m "feat: environments IPC + preload bridge; requests.send accepts envName"
```

---

### Task 5: envStore + tabsStore integration

**Files:**
- Create: `src/renderer/state/envStore.ts`
- Modify: `src/renderer/state/tabsStore.ts`

- [ ] **Step 1: Create `src/renderer/state/envStore.ts`**

```ts
import { create } from 'zustand';

interface EnvState {
  /** Globally active environment name. null = no env active. */
  activeName: string | null;
  setActive: (name: string | null) => void;
}

export const useEnvStore = create<EnvState>((set) => ({
  activeName: null,
  setActive: (name) => set({ activeName: name }),
}));
```

- [ ] **Step 2: Update `src/renderer/state/tabsStore.ts`**

Read the file. Modify the `send` action to:
1. Read `useEnvStore.getState().activeName`.
2. Compute `projectPath` from the request path + workspace via `useWorkspaceStore.getState().workspace`.
3. Pass both to `api.requests.send`.

Add imports at top:

```ts
import { useEnvStore } from './envStore';
import { useWorkspaceStore } from './workspaceStore';
```

Replace the body of `send`:

```ts
send: async (path) => {
  const tab = get().tabs.find((t) => t.path === path);
  if (!tab) return null;
  cancelTimer(path);
  set({
    tabs: get().tabs.map((t) =>
      t.path === path ? { ...t, sending: true } : t,
    ),
  });
  const ws = useWorkspaceStore.getState().workspace;
  const project = ws?.projects.find((p) => path.startsWith(p.path + '/')) ?? null;
  const envName = useEnvStore.getState().activeName;
  const result = await api.requests.send(
    path,
    tab.draft,
    project?.path ?? null,
    envName,
  );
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
```

- [ ] **Step 3: Update tabsStore tests**

The existing tabsStore tests call `send` and assert on the mock. The mocked api.requests.send now receives 4 args. Tests should still pass — but if `useWorkspaceStore` and `useEnvStore` aren't initialized in the test setup, `useWorkspaceStore.getState().workspace` returns `null` (default), and `useEnvStore.getState().activeName` returns `null`. So `send` is called with `(path, draft, null, null)`. That matches the existing assertions on `mock.calls[0][1]`.

Run tests to confirm:

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- tabsStore
```

If anything fails, adjust.

- [ ] **Step 4: Verify full suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/envStore.ts src/renderer/state/tabsStore.ts src/test/tabsStore.test.ts
git commit -m "feat: envStore for active env name; tabsStore.send passes projectPath + envName"
```

---

### Task 6: EnvSelector + EditEnvironmentDialog + NewEnvironmentDialog

**Files:**
- Create: `src/renderer/components/EnvSelector.tsx`
- Create: `src/renderer/components/dialogs/EditEnvironmentDialog.tsx`
- Create: `src/renderer/components/dialogs/NewEnvironmentDialog.tsx`

- [ ] **Step 1: `EnvSelector.tsx`**

```tsx
import { Globe } from 'lucide-react';
import { useEnvStore } from '@/renderer/state/envStore';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

export function EnvSelector() {
  const activeName = useEnvStore((s) => s.activeName);
  const setActive = useEnvStore((s) => s.setActive);
  const workspace = useWorkspaceStore((s) => s.workspace);

  // Collect distinct env names across all projects.
  const allNames = new Set<string>();
  workspace?.projects.forEach((p) => p.environments.forEach((e) => allNames.add(e.name)));
  const names = Array.from(allNames).sort();

  return (
    <label className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs">
      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
      <select
        value={activeName ?? ''}
        onChange={(e) => setActive(e.target.value || null)}
        className="bg-transparent outline-none"
      >
        <option value="">No env</option>
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
```

- [ ] **Step 2: `NewEnvironmentDialog.tsx`**

```tsx
import { useState } from 'react';
import { Dialog } from '@/renderer/components/ui/Dialog';
import { api } from '@/renderer/lib/api';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

interface Props { open: boolean; onClose: () => void; projectPath: string }

export function NewEnvironmentDialog({ open, onClose, projectPath }: Props) {
  const refresh = useWorkspaceStore((s) => s.refresh);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setName(''); setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true); setError(null);
    const r = await api.environments.create(projectPath, name.trim());
    setBusy(false);
    if (r.ok) {
      await refresh();
      handleClose();
    } else {
      setError(r.message);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} title="New environment">
      <div className="space-y-3">
        <label className="block text-xs font-medium text-muted-foreground">
          Environment name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
            className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-sm font-normal text-foreground"
            placeholder="dev"
          />
        </label>
        {error && <div className="text-xs text-rose-500">{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={handleClose}
            className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent">
            Cancel
          </button>
          <button type="button" onClick={() => void submit()} disabled={busy || !name.trim()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? 'Creating…' : 'Create'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
```

- [ ] **Step 3: `EditEnvironmentDialog.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { Dialog } from '@/renderer/components/ui/Dialog';
import { api } from '@/renderer/lib/api';
import type { Environment } from '@/shared/types';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Absolute path to the *.env.json file */
  envPath: string;
}

interface Row { key: string; value: string }

const toRows = (vars: Record<string, string>): Row[] =>
  Object.entries(vars).map(([key, value]) => ({ key, value }));

const toMap = (rows: Row[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (r.key.trim() === '') continue;
    out[r.key] = r.value;
  }
  return out;
};

export function EditEnvironmentDialog({ open, onClose, envPath }: Props) {
  const [env, setEnv] = useState<Environment | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const r = await api.environments.read(envPath);
      if (cancelled) return;
      if (r.ok) {
        setEnv(r.environment);
        setRows(toRows(r.environment.variables));
      } else {
        setError(r.message);
      }
    })();
    return () => { cancelled = true; };
  }, [open, envPath]);

  const handleClose = () => {
    setEnv(null); setRows([]); setError(null); setBusy(false);
    onClose();
  };

  const submit = async () => {
    if (!env) return;
    setBusy(true); setError(null);
    const r = await api.environments.update(envPath, { name: env.name, variables: toMap(rows) });
    setBusy(false);
    if (r.ok) handleClose();
    else setError(r.message);
  };

  return (
    <Dialog open={open} onClose={handleClose} title={env ? `Edit "${env.name}"` : 'Edit environment'}>
      {!env && !error && <div className="text-xs text-muted-foreground">Loading…</div>}
      {error && <div className="text-xs text-rose-500">{error}</div>}
      {env && (
        <div className="space-y-2">
          <div className="space-y-1">
            {rows.length === 0 && (
              <div className="text-xs text-muted-foreground">No variables yet. Add one below.</div>
            )}
            {rows.map((row, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="text"
                  value={row.key}
                  onChange={(e) => setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, key: e.target.value } : r))}
                  placeholder="key"
                  className="h-8 flex-1 rounded-md border border-border bg-background px-2 font-mono text-xs"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, value: e.target.value } : r))}
                  placeholder="value"
                  className="h-8 flex-[2] rounded-md border border-border bg-background px-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="remove"
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, { key: '', value: '' }])}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Plus className="h-3 w-3" /> Add variable
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={handleClose}
              className="h-9 rounded-md border border-border px-3 text-sm hover:bg-accent">
              Cancel
            </button>
            <button type="button" onClick={() => void submit()} disabled={busy}
              className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
```

- [ ] **Step 4: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/EnvSelector.tsx src/renderer/components/dialogs/EditEnvironmentDialog.tsx src/renderer/components/dialogs/NewEnvironmentDialog.tsx
git commit -m "feat: EnvSelector + Edit/New environment dialogs"
```

---

### Task 7: Wire EnvSelector into RequestEditor; env affordances into Tree

**Files:**
- Modify: `src/renderer/components/RequestEditor.tsx`
- Modify: `src/renderer/components/Tree.tsx`

- [ ] **Step 1: Add `<EnvSelector />` to `RequestEditor.tsx`**

Read the file. Add import:

```ts
import { EnvSelector } from './EnvSelector';
```

In the URL bar row, place EnvSelector between the URL bar and Send button:

```tsx
<div className="flex gap-2">
  <div className="flex-1">
    <UrlBar
      method={r.method ?? 'GET'}
      url={r.url}
      onMethodChange={(m: HttpMethod) => setPatch({ method: m })}
      onUrlChange={(u) => setPatch({ url: u })}
    />
  </div>
  <EnvSelector />
  <button
    type="button"
    onClick={handleSend}
    ...
  >
    ...
  </button>
</div>
```

- [ ] **Step 2: Update `Tree.tsx` for env affordances**

Read the file. In `ProjectNode`:

1. Add imports:

```ts
import { NewEnvironmentDialog } from './dialogs/NewEnvironmentDialog';
import { EditEnvironmentDialog } from './dialogs/EditEnvironmentDialog';
import type { EnvironmentRef } from '@/shared/types';
```

2. Add a `[newEnvOpen, setNewEnvOpen] = useState(false)` and a `[editingEnvPath, setEditingEnvPath] = useState<string | null>(null)`.

3. In the project's "+" dropdown, add a third menu item:

```tsx
<DropdownMenuItem onSelect={() => setNewEnvOpen(true)}>
  <Globe className="h-3.5 w-3.5" /> New environment
</DropdownMenuItem>
```

(`Globe` is already imported.)

4. Replace the existing env chip rendering with clickable chips:

Currently the env chip block is:
```tsx
{envs.length > 0 && (
  <div className="mt-1 flex items-center gap-1 px-3 text-[10px] uppercase tracking-wide text-muted-foreground">
    <Globe className="h-3 w-3" />
    <span>{envs.map((e) => e.name).join(' · ')}</span>
  </div>
)}
```

Replace with:
```tsx
{envs.length > 0 && (
  <div className="mt-1 flex flex-wrap items-center gap-1 px-3 text-[10px] uppercase tracking-wide text-muted-foreground">
    <Globe className="h-3 w-3" />
    {envs.map((e) => (
      <button
        key={e.path}
        type="button"
        onClick={() => setEditingEnvPath(e.path)}
        className="rounded px-1 hover:bg-accent hover:text-foreground"
        title="Edit environment"
      >
        {e.name}
      </button>
    ))}
  </div>
)}
```

But the prop type for envs is currently `{ name: string }[]` — we need the `path` too. Update the `ProjectNode` props:

```tsx
export function ProjectNode({
  path,
  name,
  envs,
  folders,
  requests,
}: {
  path: string;
  name: string;
  envs: EnvironmentRef[];
  folders: Folder[];
  requests: RequestRef[];
}) {
```

(Replace `{ name: string }[]` with the full `EnvironmentRef[]` type.) The Sidebar already passes `p.environments` which matches `EnvironmentRef[]`.

5. Add the dialogs at the bottom of the component (alongside existing ones):

```tsx
<NewEnvironmentDialog open={newEnvOpen} onClose={() => setNewEnvOpen(false)} projectPath={path} />
{editingEnvPath && (
  <EditEnvironmentDialog
    open={editingEnvPath !== null}
    onClose={() => setEditingEnvPath(null)}
    envPath={editingEnvPath}
  />
)}
```

- [ ] **Step 3: Verify**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit && npm test 2>&1 | tail -5 && npm run lint 2>&1 | tail -5
```

If `Sidebar.test.tsx` fails because `envs` prop type changed, update the mock fixture to use the proper `EnvironmentRef[]` shape (it likely already does — the fixture matches `Project.environments` which is `EnvironmentRef[]`).

- [ ] **Step 4: Renderer build**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx vite build --config vite.renderer.config.ts && rm -rf dist
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/RequestEditor.tsx src/renderer/components/Tree.tsx
git commit -m "feat: EnvSelector in editor; env chip clickable + 'New environment' menu in project"
```

---

### Task 8: Boot verification

**Files:** none.

- [ ] **Step 1: Boot the app**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm start
```

- [ ] **Step 2: Manual checklist**

1. **Create an environment.** Hover a project → "+" → "New environment" → "dev" → Create. Project shows a `dev` chip in the tree.
2. **Edit env.** Click the `dev` chip → dialog opens. Add `baseUrl=https://httpbin.org`. Save. Open the file in Finder to verify `dev.env.json` has the variable.
3. **Activate env.** EnvSelector dropdown next to Send → pick `dev`.
4. **Use a variable.** Open or create a request with URL `{{baseUrl}}/get`. Click Send. Response should be from `https://httpbin.org/get`.
5. **Variable in headers + body.** Add header `X-Token: {{token}}`. Without `token` in env: send → response shows red `unresolved-variable: token`. Add `token=mysecret` to env. Save env. Send again → succeeds, server echoes `X-Token: mysecret`.
6. **Switch env.** Create a `prod` env with `baseUrl=https://example.com`. Switch EnvSelector to `prod`. Send → URL resolves to `https://example.com/get` (will likely return a different response).
7. **No env active.** Set EnvSelector to "No env". Send a request that has `{{baseUrl}}` → should error with `unresolved-variable: baseUrl (no environment selected)`.
8. **Multiple projects, same env name.** Create another project and a `dev` env in it. Switch to `dev`. Each project's request resolves against its own `dev`.
9. **Persistence.** lastResponse for an unresolved-variable failure also shows on reopen (preserved).

If anything fails, capture the error.

- [ ] **Step 3: Commit any fixes.**

---

## Definition of Done for Phase 6

- Project tree shows clickable env chips that open an editor.
- "+" menu on a project includes "New environment".
- EnvSelector dropdown lists available env names; selecting one activates that env globally.
- Send substitutes `{{var}}` in URL/headers/params/body/auth using the active env's variables before executing.
- Unresolved variables produce a clear error and never hit the network.
- Files on disk: original requests keep their `{{var}}` references; only `lastResponse` is updated.
- All tests pass: previous (100) + variableResolver (13) + environmentStore (11) + requestRunner extension (3) = 127+.
- `npx tsc --noEmit` passes. `npm run lint` passes. Commits on `develop`.

## Out of Scope (next phases)

- **Phase 7:** Auth helpers polish — OAuth 2.0 flows are still deferred. Phase 7 in this codebase becomes "GraphQL editor" since auth helpers are already done in Phase 4. (Or skip Phase 7 and renumber GraphQL to Phase 7.)
- **Phase 8:** GraphQL editor (query, variables, schema introspection later).
- **Phase 9:** Polish, file watcher, error boundaries, keyboard shortcuts.
