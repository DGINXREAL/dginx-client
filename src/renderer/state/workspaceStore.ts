import { create } from 'zustand';
import { api } from '@/renderer/lib/api';
import type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  NewRequestInput,
} from '@/shared/types';

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleRefresh = () => {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    refreshTimer = null;
    await useWorkspaceStore.getState().refresh();
    // Lazy import to avoid a static circular dependency between workspace
    // and tabs stores. By the time this fires, both modules have loaded.
    const { useTabsStore } = await import('./tabsStore');
    await useTabsStore.getState().refreshAllFromDisk();
  }, 300);
};

let unsubscribe: (() => void) | null = null;

export type WorkspaceStatus = 'idle' | 'loading' | 'loaded' | 'error';

type ErrorState = Extract<OpenWorkspaceResult, { ok: false }>;

interface WorkspaceState {
  status: WorkspaceStatus;
  workspace: Workspace | null;
  error: ErrorState | null;

  init: () => Promise<void>;
  pickAndOpen: () => Promise<void>;
  forget: () => Promise<void>;
  refresh: () => Promise<void>;

  createProject: (name: string) => Promise<CrudResult>;
  renameProject: (path: string, newName: string) => Promise<CrudResult>;
  deleteProject: (path: string) => Promise<CrudResult>;

  createFolder: (parentPath: string, name: string) => Promise<CrudResult>;
  renameFolder: (path: string, newName: string) => Promise<CrudResult>;
  deleteFolder: (path: string) => Promise<CrudResult>;

  createRequest: (parentPath: string, input: NewRequestInput) => Promise<CrudResult>;
  renameRequest: (path: string, newName: string) => Promise<CrudResult>;
  deleteRequest: (path: string) => Promise<CrudResult>;
}

type GetState = () => WorkspaceState;
type SetState = (s: Partial<WorkspaceState>) => void;

const refreshFromCurrent = async (get: GetState): Promise<{ ok: true; workspace: Workspace } | null> => {
  const current = get().workspace;
  if (!current) return null;
  const result = await api.workspace.openByPath(current.path);
  if (!result.ok) return null;
  return result;
};

const withRefresh = async (
  run: () => Promise<CrudResult>,
  set: SetState,
  get: GetState,
): Promise<CrudResult> => {
  const result = await run();
  if (result.ok) {
    const fresh = await refreshFromCurrent(get);
    if (fresh) set({ workspace: fresh.workspace });
  }
  return result;
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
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
      if (unsubscribe) unsubscribe();
      unsubscribe = api.workspace.onChange(scheduleRefresh);
    } else {
      set({ status: 'error', workspace: null, error: result });
    }
  },

  pickAndOpen: async () => {
    set({ status: 'loading', error: null });
    const result = await api.workspace.pickAndOpen();
    if (result.ok) {
      set({ status: 'loaded', workspace: result.workspace, error: null });
      if (unsubscribe) unsubscribe();
      unsubscribe = api.workspace.onChange(scheduleRefresh);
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
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    set({ status: 'idle', workspace: null, error: null });
  },

  refresh: async () => {
    const fresh = await refreshFromCurrent(get);
    if (fresh) set({ workspace: fresh.workspace });
  },

  createProject: async (name: string): Promise<CrudResult> => {
    const ws = get().workspace;
    if (!ws) return { ok: false, kind: 'fs', message: 'No workspace loaded' };
    return withRefresh(() => api.projects.create(ws.path, name), set, get);
  },
  renameProject: (path: string, newName: string): Promise<CrudResult> =>
    withRefresh(() => api.projects.rename(path, newName), set, get),
  deleteProject: (path: string): Promise<CrudResult> =>
    withRefresh(() => api.projects.delete(path), set, get),

  createFolder: (parentPath: string, name: string): Promise<CrudResult> =>
    withRefresh(() => api.folders.create(parentPath, name), set, get),
  renameFolder: (path: string, newName: string): Promise<CrudResult> =>
    withRefresh(() => api.folders.rename(path, newName), set, get),
  deleteFolder: (path: string): Promise<CrudResult> =>
    withRefresh(() => api.folders.delete(path), set, get),

  createRequest: (parentPath: string, input: NewRequestInput): Promise<CrudResult> =>
    withRefresh(() => api.requests.create(parentPath, input), set, get),
  renameRequest: (path: string, newName: string): Promise<CrudResult> =>
    withRefresh(() => api.requests.rename(path, newName), set, get),
  deleteRequest: (path: string): Promise<CrudResult> =>
    withRefresh(() => api.requests.delete(path), set, get),
}));
