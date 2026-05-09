export type RequestType = 'http' | 'graphql';

export type HttpMethod =
  | 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface RequestRef {
  /** absolute path to the .req.json file */
  path: string;
  /** display name from the file's `name` field */
  name: string;
  type: RequestType;
  /** present when type === 'http' */
  method?: HttpMethod;
}

export interface EnvironmentRef {
  /** absolute path to the .env.json file */
  path: string;
  /** display name from the file's `name` field */
  name: string;
}

export interface Folder {
  /** absolute path to the folder on disk */
  path: string;
  /** folder name (from _folder.json or the directory name) */
  name: string;
  folders: Folder[];
  requests: RequestRef[];
}

export interface Project {
  /** absolute path to the project folder */
  path: string;
  /** display name from project.json or the directory name */
  name: string;
  /** description from project.json, optional */
  description?: string;
  /** name of the active environment for this project; persisted in project.json */
  activeEnvironment?: string;
  folders: Folder[];
  requests: RequestRef[];
  environments: EnvironmentRef[];
}

export interface Workspace {
  /** absolute path to the workspace folder */
  path: string;
  /** display name from workspace.json */
  name: string;
  projects: Project[];
}

export type OpenWorkspaceResult =
  | { ok: true; workspace: Workspace }
  | { ok: false; kind: 'cancelled' | 'not-empty' | 'not-found' | 'invalid' | 'permission'; message: string };

export type CrudErrorKind =
  | 'invalid-name'
  | 'exists'
  | 'not-found'
  | 'permission'
  | 'fs';

export type CrudResult =
  | { ok: true; path: string }
  | { ok: false; kind: CrudErrorKind; message: string };

export interface NewRequestInput {
  name: string;
  type: RequestType;
  method?: HttpMethod;
}

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

export type Auth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; username: string; password: string }
  | { type: 'api-key'; key: string; value: string; in: 'header' | 'query' };

export type Body =
  | { type: 'none' }
  | { type: 'json'; content: string }
  | { type: 'text'; content: string };

export interface Request {
  id: string;
  name: string;
  type: RequestType;
  method?: HttpMethod;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  auth: Auth;
  body: Body;
  /** When false, the request executor skips TLS certificate verification.
   *  Omitted from disk for the default-on case; only persisted as `false`. */
  verifySsl?: boolean;
  /** Present when type === 'graphql'. Phase 8 owns the editor for this. */
  graphql?: { query: string; variables: string };
  /** Phase 5 owns this; included here so reads round-trip cleanly. */
  lastResponse?: RunResult;
}

export interface Header {
  name: string;
  value: string;
}

export type RunErrorKind =
  | 'network' | 'timeout' | 'invalid-url' | 'tls' | 'aborted'
  | 'unresolved-variable' | 'invalid-variables-json' | 'unknown';

export type RunResult =
  | {
      ok: true;
      status: number;
      statusText: string;
      headers: Header[];
      body: string;
      isBinary: boolean;
      timeMs: number;
      sizeBytes: number;
    }
  | {
      ok: false;
      kind: RunErrorKind;
      message: string;
    };

export interface Environment {
  name: string;
  variables: Record<string, string>;
}
