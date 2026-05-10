import { create } from 'zustand';

const STORAGE_KEY = 'dginx-tree-expansion';

const load = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
    return {};
  } catch {
    return {};
  }
};

const persist = (expanded: Record<string, boolean>): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(expanded));
  } catch {
    // Ignore quota / privacy-mode errors — UX is non-critical.
  }
};

interface State {
  expanded: Record<string, boolean>;
  setExpanded: (path: string, value: boolean) => void;
}

export const useTreeExpansionStore = create<State>((set, get) => ({
  expanded: load(),
  setExpanded: (path, value) => {
    const next = { ...get().expanded, [path]: value };
    set({ expanded: next });
    persist(next);
  },
}));
