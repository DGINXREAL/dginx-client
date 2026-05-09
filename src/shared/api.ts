import type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  CrudErrorKind,
  NewRequestInput,
  Request,
  RunResult,
  Environment,
  Auth,
  KeyValue,
} from './types';
import type { IntrospectionQuery } from 'graphql';

export type ReadRequestResult =
  | { ok: true; request: Request }
  | { ok: false; kind: CrudErrorKind; message: string };

export type UpdateRequestResult =
  | { ok: true; path: string }
  | { ok: false; kind: CrudErrorKind; message: string };

export type ReadEnvResult =
  | { ok: true; environment: Environment }
  | { ok: false; kind: CrudErrorKind; message: string };

export interface IntrospectInput {
  url: string;
  headers: KeyValue[];
  auth: Auth;
  verifySsl?: boolean;
  projectPath: string | null;
  envName: string | null;
}

export type IntrospectResult =
  | { ok: true; introspection: IntrospectionQuery }
  | {
      ok: false;
      kind: 'unresolved-variable' | 'network' | 'invalid-response' | 'graphql-errors' | 'unknown';
      message: string;
    };

export interface DginxApi {
  ping: () => Promise<'pong'>;

  workspace: {
    getSavedPath: () => Promise<string | null>;
    pickAndOpen: () => Promise<OpenWorkspaceResult>;
    openByPath: (path: string) => Promise<OpenWorkspaceResult>;
    forget: () => Promise<void>;
    onChange: (handler: () => void) => () => void;
  };

  projects: {
    create: (workspacePath: string, name: string) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
    setActiveEnvironment: (path: string, envName: string | null) => Promise<CrudResult>;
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
    read: (path: string) => Promise<ReadRequestResult>;
    update: (path: string, request: Request) => Promise<UpdateRequestResult>;
    send: (path: string, request: Request, projectPath: string | null, envName: string | null) => Promise<RunResult>;
  };

  environments: {
    read: (path: string) => Promise<ReadEnvResult>;
    update: (path: string, env: Environment) => Promise<CrudResult>;
    create: (projectPath: string, name: string) => Promise<CrudResult>;
    rename: (path: string, newName: string) => Promise<CrudResult>;
    delete: (path: string) => Promise<CrudResult>;
  };

  schema: {
    introspect: (input: IntrospectInput) => Promise<IntrospectResult>;
  };
}

export type {
  Workspace,
  OpenWorkspaceResult,
  CrudResult,
  NewRequestInput,
  Request,
  RunResult,
  Environment,
};

declare global {
  interface Window {
    api: DginxApi;
  }
}

export {};
