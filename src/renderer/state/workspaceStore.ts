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
