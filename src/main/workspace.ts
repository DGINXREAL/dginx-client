import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import type {
  Workspace,
  Project,
  Folder,
  RequestRef,
  EnvironmentRef,
  HttpMethod,
  RequestType,
} from '@/shared/types';

const WORKSPACE_FILE = 'workspace.json';
const PROJECT_FILE = 'project.json';
const ENVIRONMENTS_DIR = 'environments';
const REQUEST_SUFFIX = '.req.json';
const ENV_SUFFIX = '.env.json';
const FOLDER_META = '_folder.json';

const IGNORABLE = new Set(['.DS_Store', 'Thumbs.db', '.git', WORKSPACE_FILE]);

const HTTP_METHODS: ReadonlySet<HttpMethod> = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
]);

const readJson = async <T>(path: string): Promise<T | null> => {
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const isRequestType = (v: unknown): v is RequestType => v === 'http' || v === 'graphql';

const isHttpMethod = (v: unknown): v is HttpMethod =>
  typeof v === 'string' && HTTP_METHODS.has(v as HttpMethod);

interface RequestFileShallow {
  name?: unknown;
  type?: unknown;
  method?: unknown;
}

const readRequestRef = async (path: string): Promise<RequestRef | null> => {
  const data = await readJson<RequestFileShallow>(path);
  if (!data || !isRequestType(data.type)) return null;
  const name = typeof data.name === 'string' ? data.name : basename(path, REQUEST_SUFFIX);
  const ref: RequestRef = { path, name, type: data.type };
  if (data.type === 'http' && isHttpMethod(data.method)) ref.method = data.method;
  return ref;
};

interface EnvFileShallow {
  name?: unknown;
}

const readEnvRef = async (path: string): Promise<EnvironmentRef> => {
  const data = await readJson<EnvFileShallow>(path);
  const name = typeof data?.name === 'string' ? data.name : basename(path, ENV_SUFFIX);
  return { path, name };
};

interface FolderMeta { name?: unknown }

const readFolderName = async (folderPath: string): Promise<string> => {
  const meta = await readJson<FolderMeta>(join(folderPath, FOLDER_META));
  if (meta && typeof meta.name === 'string') return meta.name;
  return basename(folderPath);
};

const scanFolder = async (folderPath: string): Promise<Folder> => {
  const entries = await readdir(folderPath, { withFileTypes: true });
  const folders: Folder[] = [];
  const requests: RequestRef[] = [];
  for (const entry of entries) {
    const full = join(folderPath, entry.name);
    if (entry.isDirectory()) {
      folders.push(await scanFolder(full));
    } else if (entry.isFile() && entry.name.endsWith(REQUEST_SUFFIX)) {
      const ref = await readRequestRef(full);
      if (ref) requests.push(ref);
    }
  }
  return {
    path: folderPath,
    name: await readFolderName(folderPath),
    folders,
    requests,
  };
};

interface ProjectFileShallow { name?: unknown; description?: unknown; activeEnvironment?: unknown }

const scanProject = async (projectPath: string): Promise<Project> => {
  const meta = await readJson<ProjectFileShallow>(join(projectPath, PROJECT_FILE));
  const name = typeof meta?.name === 'string' ? meta.name : basename(projectPath);
  const description = typeof meta?.description === 'string' ? meta.description : undefined;
  const activeEnvironment = typeof meta?.activeEnvironment === 'string' ? meta.activeEnvironment : undefined;

  const entries = await readdir(projectPath, { withFileTypes: true });
  const folders: Folder[] = [];
  const requests: RequestRef[] = [];
  let environments: EnvironmentRef[] = [];

  for (const entry of entries) {
    if (entry.name === PROJECT_FILE || entry.name === FOLDER_META) continue;
    const full = join(projectPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ENVIRONMENTS_DIR) {
        const envEntries = await readdir(full, { withFileTypes: true });
        environments = await Promise.all(
          envEntries
            .filter((e) => e.isFile() && e.name.endsWith(ENV_SUFFIX))
            .map((e) => readEnvRef(join(full, e.name))),
        );
      } else {
        folders.push(await scanFolder(full));
      }
    } else if (entry.isFile() && entry.name.endsWith(REQUEST_SUFFIX)) {
      const ref = await readRequestRef(full);
      if (ref) requests.push(ref);
    }
  }

  return {
    path: projectPath,
    name,
    description,
    ...(activeEnvironment !== undefined ? { activeEnvironment } : {}),
    folders,
    requests,
    environments,
  };
};

interface WorkspaceFileShallow { name?: unknown; version?: unknown }

export const scanWorkspace = async (workspacePath: string): Promise<Workspace> => {
  const meta = await readJson<WorkspaceFileShallow>(join(workspacePath, WORKSPACE_FILE));
  if (!meta) {
    throw new Error(`Missing or unreadable workspace.json at ${workspacePath}`);
  }
  const name = typeof meta.name === 'string' ? meta.name : basename(workspacePath);

  const entries = await readdir(workspacePath, { withFileTypes: true });
  const projects: Project[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (IGNORABLE.has(entry.name)) continue;
    projects.push(await scanProject(join(workspacePath, entry.name)));
  }

  return { path: workspacePath, name, projects };
};

export const isEmptyWorkspaceCandidate = async (path: string): Promise<boolean> => {
  const entries = await readdir(path);
  return entries.every((e) => IGNORABLE.has(e));
};

export const initializeWorkspace = async (
  path: string,
  name: string,
): Promise<void> => {
  await mkdir(path, { recursive: true });
  await writeFile(
    join(path, WORKSPACE_FILE),
    JSON.stringify({ name, version: 1 }, null, 2),
    'utf8',
  );
};
