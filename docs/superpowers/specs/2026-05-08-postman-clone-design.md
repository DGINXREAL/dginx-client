# dginxClient — Design Spec

A Postman-like API client built on Electron. Personal-first, with an architecture that won't need a rewrite when sharing/sync features get added later.

## Goals (v1)

- Send and inspect HTTP requests (all standard methods, params, headers, body types).
- Send GraphQL requests (query + variables).
- Organize requests in projects and nested folders.
- Switch between environments via `{{variable}}` substitution.
- Auth helpers: Bearer token, Basic auth, API key.
- Cache the last response per request so reopening shows it again.

Explicitly **out of scope for v1**: auto-history log, request scripting/tests, OAuth 2.0 flows, mock servers, monitors, team sync, encrypted secrets / OS keychain, end-to-end Playwright tests.

## Stack

| Concern | Choice |
|---|---|
| Shell | Electron + Electron Forge + Vite (already in starter) |
| Language | TypeScript |
| UI framework | React |
| Styling | Tailwind CSS |
| Components | shadcn/ui (Radix primitives, copy-paste components) |
| State | Zustand |
| Code editors | CodeMirror 6 (request body, response viewer, GraphQL) |
| Resizable panels | `react-resizable-panels` |
| HTTP execution | `undici` (Node) in main process |
| File watching | `chokidar` in main process |
| Theme | Dark + light, follow system by default |
| Tests | Vitest + React Testing Library |

## Architecture

### Process split

- **Main process** (Node-side): all HTTP/GraphQL execution, all file I/O, workspace management. The "backend".
- **Renderer process** (Chromium-side): React UI only. No direct network or filesystem access.
- **Preload script**: exposes a typed `window.api` bridge. Every renderer→main call goes through it.

**Why request execution lives in main:**
- No CORS, no mixed-content blocking, no Chromium fetch quirks.
- Custom TLS (self-signed certs, client certs) works cleanly via Node.
- Cookies are ours to manage, not Chromium's.
- Easier to add timeout, abort, redirect-following, custom DNS later.

**Why file I/O lives in main:**
- Renderer should not have direct fs access (security best practice).
- Single source of truth for workspace state; renderer just calls `api.requests.save(...)`.

### Boundaries

- The IPC surface is the only contract between renderer and main. Both sides import the same TypeScript types from `shared/`. Changing one catches mismatches in the other at compile time.
- Renderer never knows whether a request was executed locally, proxied, or mocked. Main can swap implementations.
- Renderer never imports from main. Main never imports React.

## Data Model & On-disk Layout

A workspace is a folder the user picks once on first launch. Inside it, each project is a subfolder.

```
my-workspace/
├── workspace.json                  ← workspace name, version, settings
├── my-api/                         ← project (one folder per project)
│   ├── project.json                ← name, description, default env
│   ├── environments/
│   │   ├── dev.env.json
│   │   └── prod.env.json
│   ├── _folder.json                ← optional: ordering of root items
│   ├── login.req.json              ← request at project root
│   └── auth/                       ← folder
│       ├── _folder.json            ← folder name + child order
│       ├── signup.req.json
│       └── refresh.req.json
└── another-project/
    └── ...
```

### Request file (`*.req.json`)

```json
{
  "id": "uuid-v4",
  "name": "Login",
  "type": "http",
  "method": "POST",
  "url": "{{baseUrl}}/login",
  "params":  [{ "key": "v", "value": "1", "enabled": true }],
  "headers": [{ "key": "X-Trace", "value": "{{traceId}}", "enabled": true }],
  "auth":    { "type": "bearer", "token": "{{token}}" },
  "body":    { "type": "json", "content": "{ \"email\": \"...\" }" },
  "graphql": { "query": "...", "variables": "{...}" },
  "lastResponse": { "status": 200, "headers": [], "body": "...", "timeMs": 142, "sizeBytes": 1234 }
}
```

- `type` is `"http"` or `"graphql"`. The `graphql` field is only used when `type === "graphql"`.
- `body.type` is one of `"none" | "json" | "text" | "form-urlencoded" | "form-data"`.
- `auth.type` is one of `"none" | "bearer" | "basic" | "api-key"`. (OAuth 2.0 deferred.) Concrete shapes:
  - `{ type: "none" }`
  - `{ type: "bearer", token: string }`
  - `{ type: "basic", username: string, password: string }`
  - `{ type: "api-key", key: string, value: string, in: "header" | "query" }`
- `lastResponse` lives in the same file so reopening a request shows the prior result without scanning history.

### Folder metadata (`_folder.json`)

```json
{ "name": "auth", "order": ["signup.req.json", "refresh.req.json"] }
```

A bare folder without `_folder.json` is still a valid folder; ordering falls back to alphabetical.

### Environment file (`*.env.json`)

```json
{
  "name": "dev",
  "variables": {
    "baseUrl": "https://api.dev.example.com",
    "token": "..."
  }
}
```

Variables are referenced as `{{name}}` in URL, headers, body, and auth fields. Resolved server-side in main at send time.

### Secrets

For v1, environment files store secrets in plain text. Users should not commit env files unless intentionally; we'll add an `.gitignore` recommendation in workspace creation. Encrypted secrets / OS keychain integration is a v2 feature.

## Module Breakdown

Each module has one job. Files stay focused and self-contained.

### Main process

| Module | Responsibility | Depends on |
|---|---|---|
| `workspace` | Open/create workspace folder, scan structure, watch for changes (chokidar). | fs |
| `projectStore` | CRUD for projects, folders, requests. Read/write `*.req.json`, `_folder.json`, `*.env.json`. | workspace |
| `variableResolver` | Pure function that substitutes `{{vars}}` in any string using a resolved env map. | — |
| `httpExecutor` | Build & send HTTP request via `undici`. Returns normalized response (status, headers, body, time, size). | — |
| `graphqlExecutor` | Compose GraphQL POST body, hand off to `httpExecutor`, normalize response. | httpExecutor |
| `requestRunner` | Orchestrates: resolve vars → pick executor → save lastResponse. | the four above |
| `ipc` | Type-safe IPC bridge. One file per domain (workspace, requests, send, env). | all |

### Renderer

| Module | Responsibility |
|---|---|
| `app` | Shell: theme, global shortcuts, workspace boot flow. |
| `state/` | Zustand stores: `workspaceStore`, `tabsStore`, `envStore`, `themeStore`, `uiStore`. |
| `sidebar` | Project tree: projects, folders, requests. Add/rename/delete. |
| `tabs` | Open requests as tabs, dirty markers, close confirmations. |
| `requestEditor` | URL bar + method picker + tabs (Params, Headers, Auth, Body, GraphQL). |
| `responseViewer` | Status/time/size header + body view (formatted JSON / raw / headers). |
| `envPanel` | Switch active env, edit env vars inline. |
| `lib/api.ts` | Thin typed wrapper around `window.api` for renderer use. |

### Preload (bridge)

Single `window.api` namespace. Every handler is one async function with strict types. Examples:

```ts
window.api.workspace.open()
window.api.workspace.scan()
window.api.requests.save(req)
window.api.requests.delete(path)
window.api.environments.list(projectId)
window.api.send(req, envName)
```

### Shared types (`shared/`)

`Request`, `Folder`, `Project`, `Environment`, `RunResult`, IPC channel definitions. Single source of truth for both processes.

## Key Flows

### First launch

1. App boots, `workspaceStore` checks settings file (`app.getPath('userData')/settings.json`) for a saved workspace path.
2. None found → render workspace picker: "Open existing folder" or "Create new workspace".
3. User picks/creates folder → main writes `workspace.json` if missing → settings file remembers the path.
4. Sidebar populates from scanned folder.

### Send a request

```
[Renderer]                                    [Preload]            [Main]
User clicks Send
  ↓
collect requestDef from editor state
  ↓
read activeEnvironment from envStore
  ↓
api.send(requestDef, envName)  ───────────►  ipc.send  ──────►  requestRunner.run
                                                                  ↓
                                                         variableResolver.resolveAll
                                                                  ↓
                                                         pick http vs graphql executor
                                                                  ↓
                                                         execute, capture timing
                                                                  ↓
                                                         projectStore.saveLastResponse
                                                                  ↓
◄──────────────────────────────────  RunResult  ◄────────────────  return
  ↓
responseViewer renders
```

### Edit a request

- Editor changes update `tabsStore` only — file isn't touched yet (request is "dirty").
- Auto-save: 500ms debounce after last change → `api.requests.save(req)` → main writes file → tab clears dirty.
- Manual save (Cmd/Ctrl+S) bypasses the debounce.

### Switch environment

- Dropdown in the project header lists envs from active project.
- Selecting an env updates `envStore.active`. No file write — in-memory only.
- All `{{var}}` resolution happens at send time. URL bar shows raw `{{baseUrl}}/login` while editing; hover preview of resolved value can come later.

### External file change (workspace synced via git/Dropbox)

- chokidar watches the workspace folder.
- On change: notify renderer → renderer reloads affected request/folder.
- If the changed request is currently open and dirty: prompt "Reload from disk and lose changes?" / "Keep my version".

## Error Handling

The principle: errors are values, not exceptions. Anything that can fail returns a discriminated union; the UI renders the failure state.

### `RunResult`

```ts
type RunResult =
  | { ok: true;  status: number; headers: Header[]; body: string;
                 timeMs: number; sizeBytes: number }
  | { ok: false; kind: 'network' | 'timeout' | 'abort' | 'invalid-url'
                       | 'unresolved-variable' | 'tls';
                 message: string }
```

The response viewer has one job: render whichever variant came back. No try/catch in renderer.

### Variable resolution

- Unresolved `{{var}}` references return `{ ok: false, kind: 'unresolved-variable' }` *before* the request is sent — no half-resolved URLs hit the network.
- The URL bar highlights unresolved tokens visually at edit time.

### File I/O

- Workspace path missing/deleted at startup → workspace picker reopens, settings cleared.
- Corrupted `*.req.json` → load with defaults, show a banner on that request: "This file couldn't be parsed; showing defaults. Original kept as `*.req.json.bak`."
- Write failures → toast in renderer, don't drop in-memory state. User can retry by editing again.
- chokidar firing during a save we just made → ignored via a short "we just wrote this path" suppress list.

### Renderer-side

- Top-level React error boundary → "Something went wrong here" panel with a "Copy details" button. Error logged to main via IPC.
- Unhandled rejections in main → logged and surfaced through the same IPC error channel.

### Named edge cases

| Case | Behavior |
|---|---|
| Send while a previous send for the same tab is pending | New send aborts the old. |
| Close a dirty tab | Confirm dialog: Save / Discard / Cancel. |
| Rename a request to collide with a sibling | Reject in main, error toast in renderer. |
| Workspace folder unwritable (permissions changed) | Banner: "Workspace is read-only." Save buttons disabled. |
| Response body too large (e.g. 50 MB JSON) | Show first N KB + "Show full body" / "Save to file". |
| Binary response | Detect from content-type → "Binary, N bytes" + Save button. |

## Testing

- **Unit tests (Vitest)** for pure logic:
  - `variableResolver` — substitution, missing vars, escaping, nested refs.
  - `projectStore` — file path computation, rename, write atomicity.
  - `httpExecutor` — request building (headers, body types, auth), response normalization. Uses `undici`'s `MockAgent` to avoid real network.
  - `graphqlExecutor` — body composition, error response normalization.
- **Component tests (Vitest + React Testing Library)**:
  - `tabsStore` dirty/save behavior, `envStore` switching.
  - `requestEditor` interactions (URL typing, method change, header rows).
  - Error boundary fallback.
- **IPC contract tests** — a small harness that exercises every `window.api.*` handler with stub fs. Catches preload/main mismatches.
- **Out of scope for v1**: Playwright-Electron E2E.

## Implementation Phases

1. **Skeleton & tooling** — wire React, Tailwind, shadcn, Zustand into the existing Vite/Forge setup. Theme switcher. App shell with placeholder resizable panes.
2. **Workspace boot** — workspace picker, `workspace.json`, settings persistence, scan & display projects/folders/requests in sidebar (read-only).
3. **Request CRUD** — create/rename/delete projects, folders, requests. File I/O in main, sidebar reflects changes.
4. **Tabs & request editor (HTTP)** — open requests as tabs, dirty/save, URL bar + method picker, Params/Headers/Body/Auth tabs, auto-save.
5. **Send & response viewer** — IPC `send`, `httpExecutor`, response panel (formatted JSON, raw, headers), `lastResponse` persistence.
6. **Environments & variables** — env files, env panel, active env selector, `variableResolver` integrated into send.
7. **Auth helpers** — Bearer / Basic / API key. (OAuth 2.0 deferred to v1.5.)
8. **GraphQL** — `type: "graphql"` request mode, query/variables editor, `graphqlExecutor`.
9. **Polish** — file watcher integration, error boundaries, edge-case handling, keyboard shortcuts.

Each phase is independently runnable: end of phase 2 → workspace browser; end of phase 5 → can actually send requests; end of phase 6 → useful for real work.

## Future / v1.5+ (not designed yet)

- OAuth 2.0 auth helper (auth code, client credentials, device flow).
- Encrypted secrets via OS keychain.
- Request history log.
- Pre-request and post-response scripts.
- Import from Postman/Insomnia/Bruno collections.
- Sync/sharing across users (the file-based storage already makes git-based sharing trivial).
