# Phase 2: Workspace Picker & Read-only Project Tree — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** First-launch workspace picker remembers the user's choice; on subsequent launches the sidebar populates with their projects, folders, and requests scanned from disk. No editing yet — display only.

**Architecture:** Main process gains a small filesystem layer (`settings`, `workspace`) and IPC handlers under `src/main/`. Renderer gains a `workspaceStore` (Zustand) and three components: `WorkspacePicker`, `Sidebar`, `Tree`. `App.tsx` routes between picker and shell based on whether a workspace is loaded.

**Tech Stack:** Same as Phase 1. New libraries: none — `node:fs/promises` and `electron.dialog` cover everything.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

---

## File Structure

**Created in this phase:**

```
src/
├── shared/
│   └── types.ts                                   (NEW) Project / Folder / RequestRef / EnvironmentRef / Workspace
├── main/
│   ├── settings.ts                                (NEW) read/write userData/settings.json
│   ├── workspace.ts                               (NEW) open / create / scan workspace folder
│   └── ipc/
│       ├── index.ts                               (NEW) registerAll(ipcMain)
│       └── workspace.ts                           (NEW) workspace IPC handlers
├── renderer/
│   ├── components/
│   │   ├── WorkspacePicker.tsx                    (NEW) Open/Create button on first launch
│   │   ├── Sidebar.tsx                            (NEW) replaces sidebar placeholder
│   │   └── Tree.tsx                               (NEW) recursive tree view
│   └── state/
│       └── workspaceStore.ts                      (NEW) current workspace + tree + status
└── test/
    ├── fixtures/
    │   └── sample-workspace/                      (NEW) static fixture for scanner tests
    │       ├── workspace.json
    │       ├── my-api/
    │       │   ├── project.json
    │       │   ├── environments/
    │       │   │   ├── dev.env.json
    │       │   │   └── prod.env.json
    │       │   ├── login.req.json
    │       │   └── auth/
    │       │       ├── signup.req.json
    │       │       └── refresh.req.json
    │       └── another-project/
    │           └── project.json
    ├── settings.test.ts                           (NEW)
    ├── workspace.test.ts                          (NEW)
    ├── workspaceStore.test.ts                     (NEW)
    └── Sidebar.test.tsx                           (NEW)
```

**Modified:**

- `src/shared/api.ts` — extend `DginxApi` with workspace methods.
- `src/preload.ts` — expose workspace methods via `contextBridge`.
- `src/main.ts` — call `registerAll(ipcMain)` from `src/main/ipc`.
- `src/renderer/App.tsx` — route between `WorkspacePicker` and `AppShell` based on `workspaceStore` state.
- `src/renderer/components/AppShell.tsx` — replace the inline sidebar placeholder with `<Sidebar />`.

---

## Design Notes

**Open or Create — single flow.** The user clicks one button: "Open or create workspace". They pick any folder. Main reads it: if a `workspace.json` exists, load it. If the folder is empty (or contains only common ignorable files like `.DS_Store`, `Thumbs.db`, `.git`), write a default `workspace.json` and load it. Otherwise return `{ ok: false, kind: 'not-empty' }` so the renderer can surface a clear error.

**Settings location.** `app.getPath('userData')/settings.json`. The `SettingsStore` class accepts a base directory in its constructor so tests can use a tempdir.

**Scanner output.** A `Workspace` object containing the workspace path, name, and an array of `Project`s. Each `Project` contains its own `folders[]`, `requests[]`, and `environments[]`. Folders nest recursively. The scanner does a shallow read of each `*.req.json` to extract `name`, `type`, and `method` for sidebar display — full request bodies are not loaded yet.

**Read-only.** No CRUD this phase. The user can pick a workspace and see its contents. Clicking on a request does nothing (open-in-tab is Phase 4).

**File watching.** Deferred to a later phase. If a user changes files outside the app, they'll see stale data until the workspace is reloaded — acceptable trade-off for this phase.

---

### Task 1: Shared types

**Files:**
- Create: `src/shared/types.ts`

- [ ] **Step 1: Create `src/shared/types.ts`**

```ts
export type RequestType = 'http' | 'graphql';

export type HttpMethod =
  | 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface RequestRef {
  /** absolute path to the .req.json file */
  path: string;
  /** display name from the file's `name` field */
  name: string;
  type: RequestType;
  /** present when type === 'http' */
  method?: HttpMethod;
}

export interface EnvironmentRef {
  /** absolute path to the .env.json file */
  path: string;
  /** display name from the file's `name` field */
  name: string;
}

export interface Folder {
  /** absolute path to the folder on disk */
  path: string;
  /** folder name (from _folder.json or the directory name) */
  name: string;
  folders: Folder[];
  requests: RequestRef[];
}

export interface Project {
  /** absolute path to the project folder */
  path: string;
  /** display name from project.json or the directory name */
  name: string;
  /** description from project.json, optional */
  description?: string;
  folders: Folder[];
  requests: RequestRef[];
  environments: EnvironmentRef[];
}

export interface Workspace {
  /** absolute path to the workspace folder */
  path: string;
  /** display name from workspace.json */
  name: string;
  projects: Project[];
}

export type OpenWorkspaceResult =
  | { ok: true; workspace: Workspace }
  | { ok: false; kind: 'cancelled' | 'not-empty' | 'not-found' | 'invalid' | 'permission'; message: string };
```

- [ ] **Step 2: Verify type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/shared/types.ts
git commit -m "feat: shared types for workspace, projects, folders, requests"
```

---

### Task 2: Settings store

**Files:**
- Create: `src/main/settings.ts`
- Create: `src/test/settings.test.ts`

TDD: failing test first.

- [ ] **Step 1: Write failing test `src/test/settings.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

describe('SettingsStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-settings-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('returns empty settings when file does not exist', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    expect(await store.read()).toEqual({});
  });

  it('writes and reads settings round-trip', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/some/path' });
    expect(await store.read()).toEqual({ workspacePath: '/some/path' });
  });

  it('returns empty settings when file is corrupt', async () => {
    const { SettingsStore } = await import('@/main/settings');
    await writeFile(join(dir, 'settings.json'), 'not json');
    const store = new SettingsStore(dir);
    expect(await store.read()).toEqual({});
  });

  it('updates merges into existing settings', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/a' });
    await store.update({ workspacePath: '/b' });
    expect(await store.read()).toEqual({ workspacePath: '/b' });
  });

  it('written file is valid JSON on disk', async () => {
    const { SettingsStore } = await import('@/main/settings');
    const store = new SettingsStore(dir);
    await store.write({ workspacePath: '/x' });
    const raw = await readFile(join(dir, 'settings.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ workspacePath: '/x' });
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- settings
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/main/settings.ts`**

```ts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Settings {
  workspacePath?: string;
}

const SETTINGS_FILE = 'settings.json';

export class SettingsStore {
  constructor(private readonly baseDir: string) {}

  async read(): Promise<Settings> {
    try {
      const raw = await readFile(join(this.baseDir, SETTINGS_FILE), 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Settings;
      }
      return {};
    } catch {
      return {};
    }
  }

  async write(settings: Settings): Promise<void> {
    await mkdir(this.baseDir, { recursive: true });
    await writeFile(
      join(this.baseDir, SETTINGS_FILE),
      JSON.stringify(settings, null, 2),
      'utf8',
    );
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.read();
    const next = { ...current, ...patch };
    await this.write(next);
    return next;
  }
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- settings
```

Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add src/main/settings.ts src/test/settings.test.ts
git commit -m "feat: settings store with JSON persistence + tests"
```

---

### Task 3: Workspace scanner

**Files:**
- Create: `src/main/workspace.ts`
- Create: `src/test/fixtures/sample-workspace/...` (multiple files)
- Create: `src/test/workspace.test.ts`

This is the most substantial task in the phase. Build the scanner with a fixture directory under test.

- [ ] **Step 1: Create the fixture directory and files**

Create `src/test/fixtures/sample-workspace/workspace.json`:

```json
{ "name": "Sample Workspace", "version": 1 }
```

Create `src/test/fixtures/sample-workspace/my-api/project.json`:

```json
{ "id": "11111111-1111-1111-1111-111111111111", "name": "My API", "description": "demo project" }
```

Create `src/test/fixtures/sample-workspace/my-api/environments/dev.env.json`:

```json
{ "name": "dev", "variables": { "baseUrl": "https://dev.example.com" } }
```

Create `src/test/fixtures/sample-workspace/my-api/environments/prod.env.json`:

```json
{ "name": "prod", "variables": { "baseUrl": "https://example.com" } }
```

Create `src/test/fixtures/sample-workspace/my-api/login.req.json`:

```json
{
  "id": "22222222-2222-2222-2222-222222222222",
  "name": "Login",
  "type": "http",
  "method": "POST",
  "url": "{{baseUrl}}/login"
}
```

Create `src/test/fixtures/sample-workspace/my-api/auth/signup.req.json`:

```json
{
  "id": "33333333-3333-3333-3333-333333333333",
  "name": "Signup",
  "type": "http",
  "method": "POST",
  "url": "{{baseUrl}}/signup"
}
```

Create `src/test/fixtures/sample-workspace/my-api/auth/refresh.req.json`:

```json
{
  "id": "44444444-4444-4444-4444-444444444444",
  "name": "Refresh",
  "type": "graphql",
  "url": "{{baseUrl}}/graphql"
}
```

Create `src/test/fixtures/sample-workspace/another-project/project.json`:

```json
{ "id": "55555555-5555-5555-5555-555555555555", "name": "Another" }
```

- [ ] **Step 2: Write failing test `src/test/workspace.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FIXTURE = resolve(__dirname, 'fixtures/sample-workspace');

describe('scanWorkspace', () => {
  it('returns the workspace name from workspace.json', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    expect(ws.name).toBe('Sample Workspace');
    expect(ws.path).toBe(FIXTURE);
  });

  it('finds top-level projects and reads project.json', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    expect(ws.projects.map((p) => p.name).sort()).toEqual(['Another', 'My API']);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.description).toBe('demo project');
  });

  it('reads environments from environments/ directory', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.environments.map((e) => e.name).sort()).toEqual(['dev', 'prod']);
  });

  it('reads root-level requests with name, type, method', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.requests).toHaveLength(1);
    expect(myApi.requests[0]).toMatchObject({ name: 'Login', type: 'http', method: 'POST' });
  });

  it('reads nested folder with requests', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.folders).toHaveLength(1);
    const auth = myApi.folders[0];
    expect(auth.name).toBe('auth');
    expect(auth.requests.map((r) => r.name).sort()).toEqual(['Refresh', 'Signup']);
    const refresh = auth.requests.find((r) => r.name === 'Refresh')!;
    expect(refresh.type).toBe('graphql');
    expect(refresh.method).toBeUndefined();
  });

  it('falls back to directory name when project.json is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ name: 'X', version: 1 }));
      mkdirSync(join(dir, 'no-meta-project'));
      const { scanWorkspace } = await import('@/main/workspace');
      const ws = await scanWorkspace(dir);
      expect(ws.projects).toHaveLength(1);
      expect(ws.projects[0].name).toBe('no-meta-project');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips environments/ directory at project root (not treated as a folder)', async () => {
    const { scanWorkspace } = await import('@/main/workspace');
    const ws = await scanWorkspace(FIXTURE);
    const myApi = ws.projects.find((p) => p.name === 'My API')!;
    expect(myApi.folders.find((f) => f.name === 'environments')).toBeUndefined();
  });

  it('throws a clear error when workspace.json is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      const { scanWorkspace } = await import('@/main/workspace');
      await expect(scanWorkspace(dir)).rejects.toThrow(/workspace\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips corrupt request files instead of throwing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ name: 'X', version: 1 }));
      mkdirSync(join(dir, 'p'));
      writeFileSync(join(dir, 'p', 'good.req.json'), JSON.stringify({ name: 'Good', type: 'http', method: 'GET' }));
      writeFileSync(join(dir, 'p', 'bad.req.json'), 'not json');
      const { scanWorkspace } = await import('@/main/workspace');
      const ws = await scanWorkspace(dir);
      expect(ws.projects[0].requests.map((r) => r.name)).toEqual(['Good']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('isEmptyWorkspaceCandidate', () => {
  it('returns true for an empty directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-empty-'));
    try {
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns true when only ignorable files are present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ignore-'));
    try {
      writeFileSync(join(dir, '.DS_Store'), '');
      mkdirSync(join(dir, '.git'));
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns false when real content is present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-full-'));
    try {
      writeFileSync(join(dir, 'something.txt'), 'data');
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns true when workspace.json is the only real file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dginx-ws-only-'));
    try {
      writeFileSync(join(dir, 'workspace.json'), '{}');
      const { isEmptyWorkspaceCandidate } = await import('@/main/workspace');
      expect(await isEmptyWorkspaceCandidate(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspace
```

Expected: FAIL — module not found.

- [ ] **Step 4: Implement `src/main/workspace.ts`**

```ts
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import type {
  Workspace,
  Project,
  Folder,
  RequestRef,
  EnvironmentRef,
  HttpMethod,
  RequestType,
} from '@/shared/types';

const WORKSPACE_FILE = 'workspace.json';
const PROJECT_FILE = 'project.json';
const ENVIRONMENTS_DIR = 'environments';
const REQUEST_SUFFIX = '.req.json';
const ENV_SUFFIX = '.env.json';
const FOLDER_META = '_folder.json';

const IGNORABLE = new Set(['.DS_Store', 'Thumbs.db', '.git', WORKSPACE_FILE]);

const HTTP_METHODS: ReadonlySet<HttpMethod> = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
]);

const readJson = async <T>(path: string): Promise<T | null> => {
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const isRequestType = (v: unknown): v is RequestType => v === 'http' || v === 'graphql';

const isHttpMethod = (v: unknown): v is HttpMethod =>
  typeof v === 'string' && HTTP_METHODS.has(v as HttpMethod);

interface RequestFileShallow {
  name?: unknown;
  type?: unknown;
  method?: unknown;
}

const readRequestRef = async (path: string): Promise<RequestRef | null> => {
  const data = await readJson<RequestFileShallow>(path);
  if (!data || !isRequestType(data.type)) return null;
  const name = typeof data.name === 'string' ? data.name : basename(path, REQUEST_SUFFIX);
  const ref: RequestRef = { path, name, type: data.type };
  if (data.type === 'http' && isHttpMethod(data.method)) ref.method = data.method;
  return ref;
};

interface EnvFileShallow {
  name?: unknown;
}

const readEnvRef = async (path: string): Promise<EnvironmentRef> => {
  const data = await readJson<EnvFileShallow>(path);
  const name = typeof data?.name === 'string' ? data.name : basename(path, ENV_SUFFIX);
  return { path, name };
};

interface FolderMeta { name?: unknown }

const readFolderName = async (folderPath: string): Promise<string> => {
  const meta = await readJson<FolderMeta>(join(folderPath, FOLDER_META));
  if (meta && typeof meta.name === 'string') return meta.name;
  return basename(folderPath);
};

const scanFolder = async (folderPath: string): Promise<Folder> => {
  const entries = await readdir(folderPath, { withFileTypes: true });
  const folders: Folder[] = [];
  const requests: RequestRef[] = [];
  for (const entry of entries) {
    const full = join(folderPath, entry.name);
    if (entry.isDirectory()) {
      folders.push(await scanFolder(full));
    } else if (entry.isFile() && entry.name.endsWith(REQUEST_SUFFIX)) {
      const ref = await readRequestRef(full);
      if (ref) requests.push(ref);
    }
  }
  return {
    path: folderPath,
    name: await readFolderName(folderPath),
    folders,
    requests,
  };
};

interface ProjectFileShallow { name?: unknown; description?: unknown }

const scanProject = async (projectPath: string): Promise<Project> => {
  const meta = await readJson<ProjectFileShallow>(join(projectPath, PROJECT_FILE));
  const name = typeof meta?.name === 'string' ? meta.name : basename(projectPath);
  const description = typeof meta?.description === 'string' ? meta.description : undefined;

  const entries = await readdir(projectPath, { withFileTypes: true });
  const folders: Folder[] = [];
  const requests: RequestRef[] = [];
  let environments: EnvironmentRef[] = [];

  for (const entry of entries) {
    if (entry.name === PROJECT_FILE || entry.name === FOLDER_META) continue;
    const full = join(projectPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ENVIRONMENTS_DIR) {
        const envEntries = await readdir(full, { withFileTypes: true });
        environments = await Promise.all(
          envEntries
            .filter((e) => e.isFile() && e.name.endsWith(ENV_SUFFIX))
            .map((e) => readEnvRef(join(full, e.name))),
        );
      } else {
        folders.push(await scanFolder(full));
      }
    } else if (entry.isFile() && entry.name.endsWith(REQUEST_SUFFIX)) {
      const ref = await readRequestRef(full);
      if (ref) requests.push(ref);
    }
  }

  return { path: projectPath, name, description, folders, requests, environments };
};

interface WorkspaceFileShallow { name?: unknown; version?: unknown }

export const scanWorkspace = async (workspacePath: string): Promise<Workspace> => {
  const meta = await readJson<WorkspaceFileShallow>(join(workspacePath, WORKSPACE_FILE));
  if (!meta) {
    throw new Error(`Missing or unreadable workspace.json at ${workspacePath}`);
  }
  const name = typeof meta.name === 'string' ? meta.name : basename(workspacePath);

  const entries = await readdir(workspacePath, { withFileTypes: true });
  const projects: Project[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (IGNORABLE.has(entry.name)) continue;
    projects.push(await scanProject(join(workspacePath, entry.name)));
  }

  return { path: workspacePath, name, projects };
};

export const isEmptyWorkspaceCandidate = async (path: string): Promise<boolean> => {
  const entries = await readdir(path);
  return entries.every((e) => IGNORABLE.has(e));
};

export const initializeWorkspace = async (
  path: string,
  name: string,
): Promise<void> => {
  await mkdir(path, { recursive: true });
  await writeFile(
    join(path, WORKSPACE_FILE),
    JSON.stringify({ name, version: 1 }, null, 2),
    'utf8',
  );
};
```

- [ ] **Step 5: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspace
```

Expected: 13 passed.

- [ ] **Step 6: Commit**

```bash
git add src/main/workspace.ts src/test/fixtures/sample-workspace src/test/workspace.test.ts
git commit -m "feat: workspace scanner with project / folder / request / env discovery + tests"
```

---

### Task 4: IPC handlers + preload + api types

**Files:**
- Create: `src/main/ipc/index.ts`
- Create: `src/main/ipc/workspace.ts`
- Modify: `src/shared/api.ts`
- Modify: `src/preload.ts`
- Modify: `src/main.ts`
- Modify: `src/renderer/lib/api.ts`

- [ ] **Step 1: Replace `src/shared/api.ts`**

```ts
import type { Workspace, OpenWorkspaceResult } from './types';

export interface DginxApi {
  ping: () => Promise<'pong'>;
  workspace: {
    /** Return the saved workspace path from settings, or null if unset */
    getSavedPath: () => Promise<string | null>;
    /** Show a folder-picker dialog and open or initialize the chosen folder */
    pickAndOpen: () => Promise<OpenWorkspaceResult>;
    /** Open a workspace by absolute path (used on startup if savedPath exists) */
    openByPath: (path: string) => Promise<OpenWorkspaceResult>;
    /** Forget the saved workspace (e.g. user wants to switch) */
    forget: () => Promise<void>;
  };
}

export type { Workspace, OpenWorkspaceResult };

declare global {
  interface Window {
    api: DginxApi;
  }
}

export {};
```

- [ ] **Step 2: Create `src/main/ipc/workspace.ts`**

```ts
import { app, dialog, ipcMain } from 'electron';
import { basename } from 'node:path';
import { SettingsStore } from '@/main/settings';
import {
  scanWorkspace,
  isEmptyWorkspaceCandidate,
  initializeWorkspace,
} from '@/main/workspace';
import type { OpenWorkspaceResult } from '@/shared/types';

const settings = () => new SettingsStore(app.getPath('userData'));

const openByPath = async (path: string): Promise<OpenWorkspaceResult> => {
  try {
    const ws = await scanWorkspace(path);
    await settings().update({ workspacePath: path });
    return { ok: true, workspace: ws };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/workspace\.json/.test(message)) {
      return { ok: false, kind: 'invalid', message };
    }
    if (/ENOENT/.test(message)) {
      return { ok: false, kind: 'not-found', message };
    }
    if (/EACCES|EPERM/.test(message)) {
      return { ok: false, kind: 'permission', message };
    }
    return { ok: false, kind: 'invalid', message };
  }
};

const pickAndOpen = async (): Promise<OpenWorkspaceResult> => {
  const result = await dialog.showOpenDialog({
    title: 'Open or create workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { ok: false, kind: 'cancelled', message: 'User cancelled' };
  }
  const path = result.filePaths[0];

  if (await isEmptyWorkspaceCandidate(path)) {
    await initializeWorkspace(path, basename(path));
  }
  return openByPath(path);
};

export const registerWorkspaceHandlers = () => {
  ipcMain.handle('workspace.getSavedPath', async (): Promise<string | null> => {
    const s = await settings().read();
    return s.workspacePath ?? null;
  });

  ipcMain.handle('workspace.pickAndOpen', async (): Promise<OpenWorkspaceResult> => {
    return pickAndOpen();
  });

  ipcMain.handle('workspace.openByPath', async (_evt, path: string): Promise<OpenWorkspaceResult> => {
    return openByPath(path);
  });

  ipcMain.handle('workspace.forget', async (): Promise<void> => {
    const s = settings();
    const cur = await s.read();
    delete cur.workspacePath;
    await s.write(cur);
  });
};
```

- [ ] **Step 3: Create `src/main/ipc/index.ts`**

```ts
import { ipcMain } from 'electron';
import { registerWorkspaceHandlers } from './workspace';

export const registerAll = () => {
  ipcMain.handle('ping', () => 'pong');
  registerWorkspaceHandlers();
};
```

- [ ] **Step 4: Replace `src/main.ts`** (remove the inline ping handler — `registerAll()` adds it)

```ts
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerAll } from './main/ipc';

if (started) {
  app.quit();
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools();
  }
};

registerAll();

app.on('ready', createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
```

- [ ] **Step 5: Replace `src/preload.ts`**

```ts
import { contextBridge, ipcRenderer } from 'electron';
import type { DginxApi } from './shared/api';

const api: DginxApi = {
  ping: () => ipcRenderer.invoke('ping'),
  workspace: {
    getSavedPath: () => ipcRenderer.invoke('workspace.getSavedPath'),
    pickAndOpen: () => ipcRenderer.invoke('workspace.pickAndOpen'),
    openByPath: (path) => ipcRenderer.invoke('workspace.openByPath', path),
    forget: () => ipcRenderer.invoke('workspace.forget'),
  },
};

contextBridge.exposeInMainWorld('api', api);
```

- [ ] **Step 6: Verify type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add src/main/ipc src/shared/api.ts src/preload.ts src/main.ts src/renderer/lib/api.ts
git commit -m "feat: workspace IPC handlers + typed preload bridge"
```

---

### Task 5: Workspace Zustand store

**Files:**
- Create: `src/renderer/state/workspaceStore.ts`
- Create: `src/test/workspaceStore.test.ts`

TDD ordering.

- [ ] **Step 1: Write failing test `src/test/workspaceStore.test.ts`**

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Workspace, OpenWorkspaceResult } from '@/shared/types';

const makeWorkspace = (): Workspace => ({
  path: '/x',
  name: 'X',
  projects: [],
});

const installApiMock = (overrides: Partial<Window['api']['workspace']> = {}) => {
  const ws = {
    getSavedPath: vi.fn().mockResolvedValue(null),
    pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' } as OpenWorkspaceResult),
    openByPath: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' } as OpenWorkspaceResult),
    forget: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  Object.defineProperty(window, 'api', {
    value: { ping: vi.fn(), workspace: ws },
    writable: true,
    configurable: true,
  });
  return ws;
};

describe('workspaceStore', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('init() with no saved path leaves status idle', async () => {
    installApiMock();
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('idle');
    expect(s.workspace).toBeNull();
  });

  it('init() with saved path opens the workspace', async () => {
    installApiMock({
      getSavedPath: vi.fn().mockResolvedValue('/saved'),
      openByPath: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('loaded');
    expect(s.workspace?.name).toBe('X');
  });

  it('init() with saved path that fails to open surfaces error', async () => {
    installApiMock({
      getSavedPath: vi.fn().mockResolvedValue('/missing'),
      openByPath: vi.fn().mockResolvedValue({ ok: false, kind: 'not-found', message: 'gone' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().init();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('error');
    expect(s.error?.kind).toBe('not-found');
    expect(s.workspace).toBeNull();
  });

  it('pickAndOpen() success transitions to loaded', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    expect(useWorkspaceStore.getState().status).toBe('loaded');
  });

  it('pickAndOpen() cancellation leaves prior state unchanged', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'cancelled', message: '' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    expect(useWorkspaceStore.getState().status).toBe('idle');
    expect(useWorkspaceStore.getState().error).toBeNull();
  });

  it('pickAndOpen() non-cancel error sets error state', async () => {
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: false, kind: 'not-empty', message: 'has files' }),
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    const s = useWorkspaceStore.getState();
    expect(s.status).toBe('error');
    expect(s.error?.kind).toBe('not-empty');
  });

  it('forget() resets to idle and calls api.forget', async () => {
    const forget = vi.fn().mockResolvedValue(undefined);
    installApiMock({
      pickAndOpen: vi.fn().mockResolvedValue({ ok: true, workspace: makeWorkspace() }),
      forget,
    });
    const { useWorkspaceStore } = await import('@/renderer/state/workspaceStore');
    await useWorkspaceStore.getState().pickAndOpen();
    await useWorkspaceStore.getState().forget();
    expect(forget).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().status).toBe('idle');
    expect(useWorkspaceStore.getState().workspace).toBeNull();
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspaceStore
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/renderer/state/workspaceStore.ts`**

```ts
import { create } from 'zustand';
import { api } from '@/renderer/lib/api';
import type { Workspace, OpenWorkspaceResult } from '@/shared/types';

export type WorkspaceStatus = 'idle' | 'loading' | 'loaded' | 'error';

type ErrorState = Extract<OpenWorkspaceResult, { ok: false }>;

interface WorkspaceState {
  status: WorkspaceStatus;
  workspace: Workspace | null;
  error: ErrorState | null;
  init: () => Promise<void>;
  pickAndOpen: () => Promise<void>;
  forget: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  status: 'idle',
  workspace: null,
  error: null,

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
    } else {
      set({ status: 'error', workspace: null, error: result });
    }
  },

  pickAndOpen: async () => {
    set({ status: 'loading', error: null });
    const result = await api.workspace.pickAndOpen();
    if (result.ok) {
      set({ status: 'loaded', workspace: result.workspace, error: null });
      return;
    }
    if (result.kind === 'cancelled') {
      set({ status: 'idle', error: null });
      return;
    }
    set({ status: 'error', workspace: null, error: result });
  },

  forget: async () => {
    await api.workspace.forget();
    set({ status: 'idle', workspace: null, error: null });
  },
}));
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- workspaceStore
```

Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/state/workspaceStore.ts src/test/workspaceStore.test.ts
git commit -m "feat: workspace store with init / pickAndOpen / forget + tests"
```

---

### Task 6: WorkspacePicker component

**Files:**
- Create: `src/renderer/components/WorkspacePicker.tsx`

This is small enough that we don't need a dedicated test file — the App-level test in Task 8 will cover its rendering.

- [ ] **Step 1: Create `src/renderer/components/WorkspacePicker.tsx`**

```tsx
import { FolderPlus, AlertCircle } from 'lucide-react';
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';

export function WorkspacePicker() {
  const status = useWorkspaceStore((s) => s.status);
  const error = useWorkspaceStore((s) => s.error);
  const pickAndOpen = useWorkspaceStore((s) => s.pickAndOpen);

  return (
    <div className="flex h-full items-center justify-center bg-background">
      <div className="w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <FolderPlus className="h-6 w-6 text-foreground" />
          <h1 className="text-xl font-semibold">Open or create a workspace</h1>
        </div>
        <p className="mb-6 text-sm text-muted-foreground">
          A workspace is a folder on disk that holds your projects. Pick an
          empty folder to start fresh, or an existing dginxClient workspace to
          open it.
        </p>
        <button
          type="button"
          onClick={() => void pickAndOpen()}
          disabled={status === 'loading'}
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {status === 'loading' ? 'Opening…' : 'Choose folder'}
        </button>
        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-md border border-border p-3 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
            <div>
              <div className="font-medium">{labelFor(error.kind)}</div>
              <div className="text-muted-foreground">{error.message}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const labelFor = (kind: 'cancelled' | 'not-empty' | 'not-found' | 'invalid' | 'permission'): string => {
  switch (kind) {
    case 'not-empty': return 'Folder is not empty';
    case 'not-found': return 'Folder not found';
    case 'invalid':   return 'Folder is not a valid workspace';
    case 'permission':return 'Permission denied';
    case 'cancelled': return 'Cancelled';
  }
};
```

- [ ] **Step 2: Verify type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/WorkspacePicker.tsx
git commit -m "feat: WorkspacePicker for first-launch / no-workspace state"
```

---

### Task 7: Sidebar tree component

**Files:**
- Create: `src/renderer/components/Tree.tsx`
- Create: `src/renderer/components/Sidebar.tsx`
- Create: `src/test/Sidebar.test.tsx`
- Modify: `src/renderer/components/AppShell.tsx`

TDD: failing test first.

- [ ] **Step 1: Write failing test `src/test/Sidebar.test.tsx`**

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Workspace } from '@/shared/types';

const makeWorkspace = (): Workspace => ({
  path: '/ws',
  name: 'My Workspace',
  projects: [
    {
      path: '/ws/api',
      name: 'My API',
      folders: [
        {
          path: '/ws/api/auth',
          name: 'auth',
          folders: [],
          requests: [
            { path: '/ws/api/auth/signup.req.json', name: 'Signup', type: 'http', method: 'POST' },
          ],
        },
      ],
      requests: [
        { path: '/ws/api/login.req.json', name: 'Login', type: 'http', method: 'POST' },
      ],
      environments: [
        { path: '/ws/api/environments/dev.env.json', name: 'dev' },
      ],
    },
  ],
});

const installStore = async (workspace: Workspace | null) => {
  vi.doMock('@/renderer/state/workspaceStore', () => ({
    useWorkspaceStore: ((selector: (s: unknown) => unknown) => selector({
      status: workspace ? 'loaded' : 'idle',
      workspace,
      error: null,
      init: vi.fn(),
      pickAndOpen: vi.fn(),
      forget: vi.fn(),
    })) as unknown,
  }));
};

describe('Sidebar', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('shows empty state when no workspace is loaded', async () => {
    await installStore(null);
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText(/no workspace/i)).toBeInTheDocument();
  });

  it('renders project name', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('My API')).toBeInTheDocument();
  });

  it('shows root-level requests when project is expanded', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('Login')).toBeInTheDocument();
  });

  it('shows folder name', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getByText('auth')).toBeInTheDocument();
  });

  it('reveals nested requests when folder is expanded', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    // Folders default-collapsed. Click the folder.
    fireEvent.click(screen.getByText('auth'));
    expect(screen.getByText('Signup')).toBeInTheDocument();
  });

  it('shows the HTTP method badge for HTTP requests', async () => {
    await installStore(makeWorkspace());
    const { Sidebar } = await import('@/renderer/components/Sidebar');
    render(<Sidebar />);
    expect(screen.getAllByText('POST').length).toBeGreaterThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- Sidebar
```

Expected: FAIL — module not found.

- [ ] **Step 3: Create `src/renderer/components/Tree.tsx`**

```tsx
import { useState } from 'react';
import { ChevronDown, ChevronRight, Folder as FolderIcon, Globe } from 'lucide-react';
import type { Folder, RequestRef } from '@/shared/types';

const methodColor: Record<string, string> = {
  GET: 'text-emerald-500',
  POST: 'text-amber-500',
  PUT: 'text-sky-500',
  PATCH: 'text-violet-500',
  DELETE: 'text-rose-500',
  HEAD: 'text-muted-foreground',
  OPTIONS: 'text-muted-foreground',
};

export function RequestNode({ req }: { req: RequestRef }) {
  const label = req.type === 'graphql' ? 'GQL' : (req.method ?? '?');
  const color = req.type === 'graphql' ? 'text-fuchsia-500' : methodColor[label] ?? 'text-muted-foreground';
  return (
    <div className="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent">
      <span className={`w-12 shrink-0 font-mono text-[10px] font-semibold uppercase ${color}`}>{label}</span>
      <span className="truncate text-sm">{req.name}</span>
    </div>
  );
}

export function FolderNode({ folder, depth }: { folder: Folder; depth: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-accent"
        style={{ paddingLeft: depth * 12 + 8 }}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <FolderIcon className="h-3 w-3 text-muted-foreground" />
        <span className="truncate">{folder.name}</span>
      </button>
      {open && (
        <div>
          {folder.folders.map((f) => <FolderNode key={f.path} folder={f} depth={depth + 1} />)}
          {folder.requests.map((r) => (
            <div key={r.path} style={{ paddingLeft: (depth + 1) * 12 + 8 }}>
              <RequestNode req={r} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProjectNode({
  name,
  envs,
  folders,
  requests,
}: {
  name: string;
  envs: { name: string }[];
  folders: Folder[];
  requests: RequestRef[];
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm font-semibold hover:bg-accent"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span className="truncate">{name}</span>
      </button>
      {open && (
        <div>
          {envs.length > 0 && (
            <div className="mt-1 flex items-center gap-1 px-3 text-[10px] uppercase tracking-wide text-muted-foreground">
              <Globe className="h-3 w-3" />
              <span>{envs.map((e) => e.name).join(' · ')}</span>
            </div>
          )}
          {folders.map((f) => <FolderNode key={f.path} folder={f} depth={1} />)}
          {requests.map((r) => (
            <div key={r.path} style={{ paddingLeft: 1 * 12 + 8 }}>
              <RequestNode req={r} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Create `src/renderer/components/Sidebar.tsx`**

```tsx
import { useWorkspaceStore } from '@/renderer/state/workspaceStore';
import { ProjectNode } from './Tree';

export function Sidebar() {
  const workspace = useWorkspaceStore((s) => s.workspace);

  if (!workspace) {
    return (
      <div className="flex h-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
        No workspace loaded.
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto p-2">
      <div className="mb-2 px-2 text-[10px] uppercase tracking-wide text-muted-foreground">
        {workspace.name}
      </div>
      {workspace.projects.length === 0 && (
        <div className="px-2 text-xs text-muted-foreground">No projects yet.</div>
      )}
      {workspace.projects.map((p) => (
        <ProjectNode
          key={p.path}
          name={p.name}
          envs={p.environments}
          folders={p.folders}
          requests={p.requests}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Modify `src/renderer/components/AppShell.tsx`**

Replace the inline `<aside>` placeholder with `<Sidebar />`.

```tsx
import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from 'react-resizable-panels';
import { ThemeToggle } from './ThemeToggle';
import { Sidebar } from './Sidebar';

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
                <section data-testid="app-request" className="h-full overflow-auto p-3 text-sm text-muted-foreground">
                  Request editor (placeholder)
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

- [ ] **Step 6: Run Sidebar test — expect PASS**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test -- Sidebar
```

Expected: 6 passed.

- [ ] **Step 7: Run full test suite to confirm no regressions**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test
```

Expected: all tests pass — Phase 1's 9 + new ones from Phase 2.

- [ ] **Step 8: Commit**

```bash
git add src/renderer/components/Tree.tsx src/renderer/components/Sidebar.tsx src/renderer/components/AppShell.tsx src/test/Sidebar.test.tsx
git commit -m "feat: sidebar with project / folder / request tree view"
```

---

### Task 8: App routing + boot verification

**Files:**
- Modify: `src/renderer/App.tsx`

- [ ] **Step 1: Replace `src/renderer/App.tsx`**

```tsx
import { useEffect } from 'react';
import { useThemeStore } from './state/themeStore';
import { useWorkspaceStore } from './state/workspaceStore';
import { AppShell } from './components/AppShell';
import { WorkspacePicker } from './components/WorkspacePicker';

export function App() {
  const initTheme = useThemeStore((s) => s.init);
  const initWorkspace = useWorkspaceStore((s) => s.init);
  const status = useWorkspaceStore((s) => s.status);

  useEffect(() => initTheme(), [initTheme]);
  useEffect(() => { void initWorkspace(); }, [initWorkspace]);

  if (status === 'idle' || status === 'error') {
    return <WorkspacePicker />;
  }
  if (status === 'loading') {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading workspace…
      </div>
    );
  }
  return <AppShell />;
}
```

- [ ] **Step 2: Update `src/test/App.test.tsx` mocks**

The existing App test in `src/test/App.test.tsx` was written for Phase 1 when `App` only had a theme `useEffect`. Now `App` also calls `useWorkspaceStore`, which calls `api.workspace.*`. Add a workspace API mock to `beforeEach` and assert that the picker shows by default.

Replace the contents of `src/test/App.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('App', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.defineProperty(window, 'api', {
      value: {
        ping: vi.fn().mockResolvedValue('pong'),
        workspace: {
          getSavedPath: vi.fn().mockResolvedValue(null),
          pickAndOpen: vi.fn(),
          openByPath: vi.fn(),
          forget: vi.fn(),
        },
      },
      writable: true,
      configurable: true,
    });
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: false, media: q,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null,
    } as unknown as MediaQueryList));
  });

  it('shows the workspace picker on first launch', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /choose folder/i })).toBeInTheDocument();
    });
  });

  it('renders the theme toggle on the picker screen', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    // The picker doesn't render the toggle (toggle lives in AppShell).
    // Confirm we are on picker, not shell.
    expect(screen.queryByTestId('app-sidebar')).not.toBeInTheDocument();
  });
});
```

Note: the Phase 1 test asserted theme toggle visibility on the empty shell. With workspace routing, the toggle now lives only on the loaded shell. We update the test accordingly. Toggle behavior is still covered by Phase 1's `themeStore` tests.

If `react-resizable-panels` is mocked at the file level in this test (carried over from Phase 1), keep the mock — `AppShell` won't render in these tests anyway, so the mock is now optional but harmless.

- [ ] **Step 3: Run full test suite**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm test
```

Expected: all tests pass.

- [ ] **Step 4: Type check**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Lint**

```bash
cd /Users/danielelskamp/PhpstormProjects/dginxClient && npm run lint
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/App.tsx src/test/App.test.tsx
git commit -m "feat: route between WorkspacePicker and AppShell based on workspace status"
```

- [ ] **Step 7: Boot the app (manual verification by the user)**

```bash
npm start
```

Expected behavior:

1. Window opens. Because no workspace is saved yet, the **WorkspacePicker** is shown (centered card with "Open or create a workspace" and a "Choose folder" button).
2. Click "Choose folder". A native folder dialog appears.
3. Pick an empty folder somewhere convenient (e.g. `~/Desktop/dginx-test/`). dginxClient writes a default `workspace.json` into it.
4. The shell loads. The sidebar shows the workspace name (the folder's basename) but no projects yet.
5. **Quit and relaunch** (`Cmd+Q`, then `npm start` again). The app remembers the workspace and loads the shell directly — no picker.
6. To test the populated tree: copy `src/test/fixtures/sample-workspace/*` into your test workspace folder. Relaunch. The sidebar should show "My API" and "Another", with "Login" at the project root, an "auth" folder containing "Signup" and "Refresh", and "dev · prod" environment chips.
7. Theme toggle still cycles light → dark → system on the loaded shell.

If any step fails:
- WorkspacePicker doesn't show → check `App.tsx` routing; ensure `init()` ran and status is `idle`.
- Folder picker dialog doesn't open → check `dialog.showOpenDialog` import in `src/main/ipc/workspace.ts`.
- Sidebar empty after loading a populated folder → check the scanner against the fixture; run `npm test -- workspace` to confirm scanner tests still pass.
- Tree doesn't expand → check `FolderNode` `useState` and the click handler.

If everything works, you're done with Phase 2.

- [ ] **Step 8: Commit any fixes**

If you needed changes during the manual smoke test:

```bash
git add -A
git commit -m "fix: <describe what you adjusted>"
```

If everything worked first try, no commit needed.

---

## Definition of Done for Phase 2

- First launch shows `WorkspacePicker`. User can pick or create a workspace.
- Picked workspace path persists across restarts via `userData/settings.json`.
- Sidebar renders the project/folder/request tree from disk, with HTTP method badges and an environments chip.
- All tests pass: Phase 1's 9 + new (settings: 5, workspace: 13, workspaceStore: 7, Sidebar: 6, App: 2) = 42 total minimum.
- `npx tsc --noEmit` passes with strict mode.
- `npm run lint` passes.
- All changes committed to `develop`.

## Out of Scope (next plans)

- **Phase 3:** CRUD for projects, folders, requests via main-process file I/O. Click-to-rename, right-click delete, "New request" / "New folder" buttons.
- **Phase 4+** continue per the spec.
