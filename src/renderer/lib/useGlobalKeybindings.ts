import { useEffect } from 'react';
import { useTabsStore } from '@/renderer/state/tabsStore';

const isModifier = (e: KeyboardEvent): boolean => e.metaKey || e.ctrlKey;

export function useGlobalKeybindings(): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isModifier(e)) return;
      const state = useTabsStore.getState();
      const path = state.activePath;
      if (!path) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        void state.send(path);
        return;
      }
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void state.save(path);
        return;
      }
      if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        state.close(path);
        return;
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
}
