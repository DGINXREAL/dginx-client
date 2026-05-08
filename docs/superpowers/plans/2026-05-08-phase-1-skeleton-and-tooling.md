# Phase 1: Skeleton & Tooling — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the bare Electron starter with a runnable React + Tailwind + shadcn-ready shell that boots into an empty resizable three-pane layout, has a working dark/light/system theme, and a green Vitest test suite.

**Architecture:** Renderer becomes a React app mounted by Vite. Tailwind handles styling, shadcn/ui primitives are installable later via the configured base. A Zustand `themeStore` controls the `class="dark"` toggle on `<html>`. `react-resizable-panels` provides the three-pane shell (sidebar / request / response). Main and preload stay essentially as-is for this phase — they just get strict TS typing and a tiny preload export to confirm the IPC bridge wiring works end-to-end.

**Tech Stack:** Electron Forge + Vite (existing) · React 18 · TypeScript · Tailwind CSS v3 · shadcn/ui (base only) · Zustand · `react-resizable-panels` · `lucide-react` · Vitest · `@testing-library/react` · jsdom.

**Spec reference:** `docs/superpowers/specs/2026-05-08-postman-clone-design.md`

---

## File Structure

**Created in this phase:**

```
postcss.config.js                       Tailwind/PostCSS pipeline
tailwind.config.ts                      Tailwind config + dark mode strategy
vitest.config.ts                        Vitest config (jsdom env)
src/
├── main.ts                             [modified] keep boot logic, switch to typed paths
├── preload.ts                          [modified] expose `window.api.ping()` for smoke test
├── renderer.tsx                        [renamed from renderer.ts] React root mount
├── index.css                           [modified] Tailwind directives + base CSS vars
├── shared/
│   └── api.ts                          IPC contract types (window.api shape)
├── renderer/
│   ├── App.tsx                         App shell, theme provider, layout
│   ├── components/
│   │   ├── AppShell.tsx                Three-pane resizable layout
│   │   └── ThemeToggle.tsx             Light/Dark/System dropdown
│   ├── state/
│   │   └── themeStore.ts               Zustand store + DOM sync
│   └── lib/
│       └── api.ts                      Typed wrapper around window.api
└── test/
    ├── setup.ts                        Vitest setup (jest-dom matchers)
    ├── App.test.tsx                    Smoke test: app renders shell
    └── themeStore.test.ts              Theme store unit test
```

**Modified:**

- `package.json` — add deps and scripts (`dev`, `test`, `test:watch`, `lint:fix`)
- `tsconfig.json` — add `jsx: "react-jsx"`, `strict: true`, path alias `@/* -> src/*`
- `vite.renderer.config.ts` — register `@vitejs/plugin-react`, path alias
- `index.html` — point to `renderer.tsx`, add `id="root"`
- `forge.config.ts` — no change required for this phase; verify build still succeeds

---

### Task 1: Install dependencies and update package.json scripts

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install runtime dependencies**

Run from project root:

```bash
npm install react react-dom zustand react-resizable-panels lucide-react clsx tailwind-merge class-variance-authority
```

Expected: installs cleanly, no peer-dep errors.

- [ ] **Step 2: Install dev dependencies**

```bash
npm install -D @types/react @types/react-dom @vitejs/plugin-react tailwindcss@^3 postcss autoprefixer vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom @types/node
```

Expected: installs cleanly.

- [ ] **Step 3: Add scripts to package.json**

Open `package.json` and replace the `"scripts"` object with:

```json
"scripts": {
  "start": "electron-forge start",
  "package": "electron-forge package",
  "make": "electron-forge make",
  "publish": "electron-forge publish",
  "lint": "eslint --ext .ts,.tsx .",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

- [ ] **Step 4: Verify install**

Run:

```bash
npm run lint
```

Expected: PASS (no lint errors on existing files).

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add React, Tailwind, Zustand, Vitest dependencies"
```

---

### Task 2: Configure TypeScript for React + path alias

**Files:**
- Modify: `tsconfig.json`

- [ ] **Step 1: Replace `tsconfig.json` contents**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "lib": ["ESNext", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": false,
    "resolveJsonModule": true,
    "esModuleInterop": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "sourceMap": true,
    "baseUrl": ".",
    "paths": { "@/*": ["src/*"] },
    "types": ["@testing-library/jest-dom"]
  },
  "include": ["src", "vite.*.config.ts", "vitest.config.ts", "forge.config.ts", "tailwind.config.ts"]
}
```

- [ ] **Step 2: Verify TypeScript still compiles**

Run:

```bash
npx tsc --noEmit
```

Expected: PASS. (May emit warnings about renderer.ts referencing globals — that's fixed in Task 5.)

If errors mention `MAIN_WINDOW_VITE_DEV_SERVER_URL` not defined, that's expected — the existing `forge.env.d.ts` provides those types and they'll pick up automatically once Vite plugin types resolve.

- [ ] **Step 3: Commit**

```bash
git add tsconfig.json
git commit -m "chore: configure tsconfig for React + strict mode + @ alias"
```

---

### Task 3: Configure Tailwind CSS

**Files:**
- Create: `tailwind.config.ts`
- Create: `postcss.config.js`
- Modify: `src/index.css`

- [ ] **Step 1: Create `tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 2: Create `postcss.config.js`**

```js
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 3: Replace `src/index.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 222 47% 11%;
    --muted: 210 40% 96%;
    --muted-foreground: 215 16% 47%;
    --accent: 210 40% 96%;
    --accent-foreground: 222 47% 11%;
    --primary: 222 47% 11%;
    --primary-foreground: 210 40% 98%;
    --border: 214 32% 91%;
    --input: 214 32% 91%;
    --ring: 222 47% 11%;
  }

  .dark {
    --background: 222 47% 11%;
    --foreground: 210 40% 98%;
    --muted: 217 33% 17%;
    --muted-foreground: 215 20% 65%;
    --accent: 217 33% 17%;
    --accent-foreground: 210 40% 98%;
    --primary: 210 40% 98%;
    --primary-foreground: 222 47% 11%;
    --border: 217 33% 17%;
    --input: 217 33% 17%;
    --ring: 213 27% 84%;
  }

  html, body, #root { height: 100%; }
  body { @apply bg-background text-foreground antialiased; margin: 0; }
}
```

- [ ] **Step 4: Commit**

```bash
git add tailwind.config.ts postcss.config.js src/index.css
git commit -m "feat: configure Tailwind with dark/light theme tokens"
```

---

### Task 4: Configure Vite renderer for React + path alias

**Files:**
- Modify: `vite.renderer.config.ts`

- [ ] **Step 1: Replace `vite.renderer.config.ts`**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add vite.renderer.config.ts
git commit -m "build: enable React plugin and @ alias in renderer Vite config"
```

---

### Task 5: Convert renderer to React entry

**Files:**
- Rename: `src/renderer.ts` → `src/renderer.tsx`
- Modify: `index.html`

- [ ] **Step 1: Rename and replace `src/renderer.ts` → `src/renderer.tsx`**

Delete the old `src/renderer.ts` and create `src/renderer.tsx`:

```tsx
import './index.css';
import { createRoot } from 'react-dom/client';
import { App } from '@/renderer/App';

const container = document.getElementById('root');
if (!container) throw new Error('#root not found');
createRoot(container).render(<App />);
```

Run:

```bash
git rm src/renderer.ts
```

- [ ] **Step 2: Replace `index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>dginxClient</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/renderer.tsx"></script>
  </body>
</html>
```

- [ ] **Step 3: Commit (will not boot yet — App.tsx is created in Task 7)**

```bash
git add src/renderer.tsx index.html
git commit -m "refactor: switch renderer entry to React + #root mount"
```

---

### Task 6: Add IPC contract type and preload smoke export

**Files:**
- Create: `src/shared/api.ts`
- Modify: `src/preload.ts`
- Modify: `src/main.ts`
- Create: `src/renderer/lib/api.ts`

- [ ] **Step 1: Create `src/shared/api.ts`**

```ts
export interface DginxApi {
  ping: () => Promise<'pong'>;
}

declare global {
  interface Window {
    api: DginxApi;
  }
}

export {};
```

- [ ] **Step 2: Replace `src/preload.ts`**

```ts
import { contextBridge, ipcRenderer } from 'electron';
import type { DginxApi } from './shared/api';

const api: DginxApi = {
  ping: () => ipcRenderer.invoke('ping'),
};

contextBridge.exposeInMainWorld('api', api);
```

- [ ] **Step 3: Add ping handler to `src/main.ts`**

In `src/main.ts`, replace the file with:

```ts
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';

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

ipcMain.handle('ping', () => 'pong');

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

- [ ] **Step 4: Create `src/renderer/lib/api.ts`**

```ts
import type { DginxApi } from '@/shared/api';

export const api: DginxApi = window.api;
```

- [ ] **Step 5: Commit**

```bash
git add src/shared/api.ts src/preload.ts src/main.ts src/renderer/lib/api.ts
git commit -m "feat: add typed window.api bridge with ping smoke endpoint"
```

---

### Task 7: Build the theme store

**Files:**
- Create: `src/renderer/state/themeStore.ts`
- Create: `src/test/setup.ts`
- Create: `vitest.config.ts`
- Create: `src/test/themeStore.test.ts`

- [ ] **Step 1: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
  },
});
```

- [ ] **Step 2: Create `src/test/setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
```

- [ ] **Step 3: Write failing test `src/test/themeStore.test.ts`**

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('themeStore', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults to system preference (matches dark)', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: q === '(prefers-color-scheme: dark)',
      media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null,
    }));
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().init();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setTheme(light) removes dark class', async () => {
    document.documentElement.classList.add('dark');
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(useThemeStore.getState().theme).toBe('light');
  });

  it('setTheme(dark) adds dark class', async () => {
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('persists theme to localStorage', async () => {
    const { useThemeStore } = await import('@/renderer/state/themeStore');
    useThemeStore.getState().setTheme('dark');
    expect(localStorage.getItem('dginx-theme')).toBe('dark');
  });
});
```

- [ ] **Step 4: Run test — expect FAIL**

```bash
npm test -- themeStore
```

Expected: FAIL — module `@/renderer/state/themeStore` doesn't exist.

- [ ] **Step 5: Implement `src/renderer/state/themeStore.ts`**

```ts
import { create } from 'zustand';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeState {
  theme: Theme;
  init: () => void;
  setTheme: (t: Theme) => void;
}

const STORAGE_KEY = 'dginx-theme';

const systemPrefersDark = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches;

const apply = (t: Theme) => {
  const isDark = t === 'dark' || (t === 'system' && systemPrefersDark());
  document.documentElement.classList.toggle('dark', isDark);
};

export const useThemeStore = create<ThemeState>((set) => ({
  theme: 'system',
  init: () => {
    const saved = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? 'system';
    apply(saved);
    set({ theme: saved });
    if (saved === 'system') {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (useThemeStore.getState().theme === 'system') apply('system');
      });
    }
  },
  setTheme: (t) => {
    localStorage.setItem(STORAGE_KEY, t);
    apply(t);
    set({ theme: t });
  },
}));
```

- [ ] **Step 6: Run test — expect PASS**

```bash
npm test -- themeStore
```

Expected: PASS (4 tests).

- [ ] **Step 7: Commit**

```bash
git add vitest.config.ts src/test/setup.ts src/renderer/state/themeStore.ts src/test/themeStore.test.ts
git commit -m "feat: theme store with light/dark/system + tests"
```

---

### Task 8: Build the App shell with resizable panes

**Files:**
- Create: `src/renderer/components/AppShell.tsx`
- Create: `src/renderer/components/ThemeToggle.tsx`
- Create: `src/renderer/App.tsx`
- Create: `src/test/App.test.tsx`

- [ ] **Step 1: Write failing smoke test `src/test/App.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('App', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'api', {
      value: { ping: vi.fn().mockResolvedValue('pong') },
      writable: true,
    });
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: false, media: q,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
      onchange: null,
    }));
  });

  it('renders the three-pane shell', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    expect(screen.getByTestId('app-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('app-request')).toBeInTheDocument();
    expect(screen.getByTestId('app-response')).toBeInTheDocument();
  });

  it('renders the theme toggle', async () => {
    const { App } = await import('@/renderer/App');
    render(<App />);
    expect(screen.getByRole('button', { name: /theme/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
npm test -- App
```

Expected: FAIL — `@/renderer/App` not found.

- [ ] **Step 3: Create `src/renderer/components/ThemeToggle.tsx`**

```tsx
import type { ReactNode } from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';
import { useThemeStore, type Theme } from '@/renderer/state/themeStore';

const icons: Record<Theme, ReactNode> = {
  light: <Sun className="h-4 w-4" />,
  dark: <Moon className="h-4 w-4" />,
  system: <Monitor className="h-4 w-4" />,
};

const order: Theme[] = ['light', 'dark', 'system'];

export function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const next = order[(order.indexOf(theme) + 1) % order.length];
  return (
    <button
      type="button"
      aria-label={`theme: ${theme} (click for ${next})`}
      onClick={() => setTheme(next)}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent"
    >
      {icons[theme]}
    </button>
  );
}
```

- [ ] **Step 4: Create `src/renderer/components/AppShell.tsx`**

```tsx
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { ThemeToggle } from './ThemeToggle';

export function AppShell() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span className="text-sm font-semibold">dginxClient</span>
        <ThemeToggle />
      </header>
      <div className="flex-1 overflow-hidden">
        <PanelGroup direction="horizontal">
          <Panel defaultSize={22} minSize={15}>
            <aside data-testid="app-sidebar" className="h-full overflow-auto border-r border-border p-3 text-sm text-muted-foreground">
              Sidebar (placeholder)
            </aside>
          </Panel>
          <PanelResizeHandle className="w-px bg-border data-[resize-handle-state=hover]:bg-ring" />
          <Panel defaultSize={78}>
            <PanelGroup direction="vertical">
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

- [ ] **Step 5: Create `src/renderer/App.tsx`**

```tsx
import { useEffect } from 'react';
import { useThemeStore } from './state/themeStore';
import { AppShell } from './components/AppShell';

export function App() {
  const init = useThemeStore((s) => s.init);
  useEffect(() => { init(); }, [init]);
  return <AppShell />;
}
```

- [ ] **Step 6: Run test — expect PASS**

```bash
npm test -- App
```

Expected: PASS (2 tests).

- [ ] **Step 7: Commit**

```bash
git add src/renderer/components/ThemeToggle.tsx src/renderer/components/AppShell.tsx src/renderer/App.tsx src/test/App.test.tsx
git commit -m "feat: app shell with resizable three-pane layout + theme toggle"
```

---

### Task 9: End-to-end boot verification

**Files:** none (manual verification)

- [ ] **Step 1: Build types**

```bash
npx tsc --noEmit
```

Expected: PASS, 0 errors.

- [ ] **Step 2: Run full test suite**

```bash
npm test
```

Expected: all tests PASS (6 total).

- [ ] **Step 3: Boot the app**

```bash
npm start
```

Expected:
- Window opens with `dginxClient` title bar.
- Three placeholder panes visible: sidebar (left), request (top-right), response (bottom-right).
- Drag handles between panes work — request/response can be resized vertically; sidebar/main horizontally.
- Theme toggle button (top-right) cycles light → dark → system; the UI flips immediately on each click.
- DevTools open and the console shows no errors.

If any of those fail, capture the error and fix before committing. Common issues:
- Tailwind classes not applied → check `content` glob in `tailwind.config.ts` includes `./src/**/*.{ts,tsx}`.
- `window.api` undefined → preload didn't build; `npm start` will rebuild it.
- Blank window → check DevTools console for unresolved imports.

- [ ] **Step 4: Commit any fixes**

If you needed to fix anything in step 3:

```bash
git add -A
git commit -m "fix: <describe the issue you hit>"
```

If everything worked first try, no commit needed.

- [ ] **Step 5: Final lint pass**

```bash
npm run lint
```

Expected: PASS. If new lint errors appeared, fix them and commit:

```bash
git add -A
git commit -m "chore: lint cleanup after phase 1"
```

---

## Out of Scope (next plans)

- **Phase 2:** Workspace picker, `workspace.json`, settings file, project tree from disk.
- **Phase 3:** Project/folder/request CRUD via main-process file I/O.
- Phases 4–9 covered by their own plans, written when each prior phase is verified working.

## Definition of Done for Phase 1

- `npm start` boots an empty React shell with three resizable panes.
- Theme toggle persists across restarts (verify by closing & relaunching).
- `npm test` passes 6+ tests (themeStore: 4, App: 2).
- `npx tsc --noEmit` passes with strict mode.
- `npm run lint` passes.
- All changes committed to `develop`.
