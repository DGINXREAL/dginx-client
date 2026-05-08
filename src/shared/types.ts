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
