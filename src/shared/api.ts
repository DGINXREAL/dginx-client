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
