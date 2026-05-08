import { create } from 'zustand';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeState {
  theme: Theme;
  init: () => () => void;
  setTheme: (t: Theme) => void;
}

const STORAGE_KEY = 'dginx-theme';

const systemPrefersDark = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches;

const apply = (t: Theme) => {
  const isDark = t === 'dark' || (t === 'system' && systemPrefersDark());
  document.documentElement.classList.toggle('dark', isDark);
};

let mediaQuery: MediaQueryList | null = null;
let mediaListener: ((e: MediaQueryListEvent) => void) | null = null;

const ensureSystemListener = () => {
  if (mediaListener) return;
  mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaListener = () => {
    if (useThemeStore.getState().theme === 'system') apply('system');
  };
  mediaQuery.addEventListener('change', mediaListener);
};

const removeSystemListener = () => {
  if (mediaQuery && mediaListener) {
    mediaQuery.removeEventListener('change', mediaListener);
  }
  mediaQuery = null;
  mediaListener = null;
};

export const useThemeStore = create<ThemeState>((set) => ({
  theme: 'system',
  init: () => {
    const saved = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? 'system';
    apply(saved);
    set({ theme: saved });
    if (saved === 'system') ensureSystemListener();
    return removeSystemListener;
  },
  setTheme: (t) => {
    localStorage.setItem(STORAGE_KEY, t);
    apply(t);
    set({ theme: t });
    if (t === 'system') ensureSystemListener();
    else removeSystemListener();
  },
}));
