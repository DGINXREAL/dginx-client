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
