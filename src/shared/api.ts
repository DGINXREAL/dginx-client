import type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  NewRequestInput,
} from './types';

export interface DginxApi {
  ping: () => Promise<'pong'>;

  workspace: {
    getSavedPath: () => Promise<string | null>;
    pickAndOpen: () => Promise<OpenWorkspaceResult>;
    openByPath: (path: string) => Promise<OpenWorkspaceResult>;
    forget: () => Promise<void>;
  };

  projects: {
    create: (workspacePath: string, name: string) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
  };

  folders: {
    create: (parentPath: string, name: string) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
  };

  requests: {
    create: (parentPath: string, input: NewRequestInput) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
  };
}

export type { Workspace, OpenWorkspaceResult, CrudResult, NewRequestInput };

declare global {
  interface Window {
    api: DginxApi;
  }
}

export {};
