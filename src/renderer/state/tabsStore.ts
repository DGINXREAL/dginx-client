import { create } from 'zustand';
import { api } from '@/renderer/lib/api';
import type { Request, RunResult } from '@/shared/types';
import { useEnvStore } from './envStore';
import { useWorkspaceStore } from './workspaceStore';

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
  /** Re-read each open tab's file from disk. Clean tabs are updated in place;
   *  dirty tabs keep the user's draft. Tabs whose file is gone are left
   *  alone — saves will surface the error. */
  refreshAllFromDisk: () => Promise<void>;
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

  refreshAllFromDisk: async () => {
    const paths = get().tabs.filter((t) => !t.dirty).map((t) => t.path);
    for (const path of paths) {
      const r = await api.requests.read(path);
      if (!r.ok) continue;
      const fresh = r.request;
      const stillClean = !get().tabs.find((t) => t.path === path)?.dirty;
      if (!stillClean) continue;
      set({
        tabs: get().tabs.map((t) =>
          t.path === path
            ? { ...t, draft: fresh, saved: fresh, response: fresh.lastResponse ?? t.response }
            : t,
        ),
      });
    }
  },
}));
