import { mkdir, rename, rm, readFile, writeFile, access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import type { CrudResult, NewRequestInput } from '@/shared/types';

const PROJECT_FILE = 'project.json';
const FOLDER_META = '_folder.json';
const REQUEST_SUFFIX = '.req.json';

const slugify = (raw: string): string =>
  raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const trimmedNameInvalid = (name: string): boolean => name.trim() === '';

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

const errorFromException = (
  err: unknown,
  fallback: 'fs' | 'not-found' | 'permission' = 'fs',
): { kind: 'fs' | 'not-found' | 'permission'; message: string } => {
  const message = err instanceof Error ? err.message : String(err);
  if (/ENOENT/.test(message)) return { kind: 'not-found', message };
  if (/EACCES|EPERM/.test(message)) return { kind: 'permission', message };
  return { kind: fallback, message };
};

// ---------------- Projects ----------------

export const createProject = async (workspacePath: string, name: string): Promise<CrudResult> => {
  if (trimmedNameInvalid(name)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const slug = slugify(name);
  if (!slug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a folder name' };
  const projectPath = join(workspacePath, slug);
  if (await exists(projectPath)) return { ok: false, kind: 'exists', message: `A project named "${slug}" already exists` };
  try {
    await mkdir(projectPath, { recursive: false });
    await writeFile(
      join(projectPath, PROJECT_FILE),
      JSON.stringify({ id: randomUUID(), name }, null, 2),
      'utf8',
    );
    return { ok: true, path: projectPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const renameProject = async (projectPath: string, newName: string): Promise<CrudResult> => {
  if (trimmedNameInvalid(newName)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const newSlug = slugify(newName);
  if (!newSlug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a folder name' };
  const parent = dirname(projectPath);
  const currentSlug = basename(projectPath);
  try {
    let finalPath = projectPath;
    if (currentSlug !== newSlug) {
      const target = join(parent, newSlug);
      if (await exists(target)) return { ok: false, kind: 'exists', message: `A project named "${newSlug}" already exists` };
      await rename(projectPath, target);
      finalPath = target;
    }
    const metaFinalPath = join(finalPath, PROJECT_FILE);
    let meta: Record<string, unknown> = {};
    try { meta = JSON.parse(await readFile(metaFinalPath, 'utf8')) as Record<string, unknown>; }
    catch { meta = { id: randomUUID() }; }
    meta.name = newName;
    await writeFile(metaFinalPath, JSON.stringify(meta, null, 2), 'utf8');
    return { ok: true, path: finalPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const deleteProject = async (projectPath: string): Promise<CrudResult> => {
  if (!(await exists(projectPath))) return { ok: false, kind: 'not-found', message: `Path does not exist: ${projectPath}` };
  try {
    await rm(projectPath, { recursive: true, force: true });
    return { ok: true, path: projectPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const setProjectActiveEnvironment = async (
  projectPath: string,
  envName: string | null,
): Promise<CrudResult> => {
  const metaPath = join(projectPath, PROJECT_FILE);
  if (!(await exists(metaPath))) {
    return { ok: false, kind: 'not-found', message: `Project file not found: ${metaPath}` };
  }
  try {
    let meta: Record<string, unknown> = {};
    try { meta = JSON.parse(await readFile(metaPath, 'utf8')) as Record<string, unknown>; }
    catch { meta = {}; }
    if (envName === null) {
      delete meta.activeEnvironment;
    } else {
      meta.activeEnvironment = envName;
    }
    await writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    return { ok: true, path: projectPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

// ---------------- Folders ----------------

export const createFolder = async (parentPath: string, name: string): Promise<CrudResult> => {
  if (trimmedNameInvalid(name)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const slug = slugify(name);
  if (!slug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a folder name' };
  const folderPath = join(parentPath, slug);
  if (await exists(folderPath)) return { ok: false, kind: 'exists', message: `A folder named "${slug}" already exists here` };
  try {
    await mkdir(folderPath, { recursive: false });
    if (slug !== name) {
      await writeFile(
        join(folderPath, FOLDER_META),
        JSON.stringify({ name }, null, 2),
        'utf8',
      );
    }
    return { ok: true, path: folderPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const renameFolder = async (folderPath: string, newName: string): Promise<CrudResult> => {
  if (trimmedNameInvalid(newName)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const newSlug = slugify(newName);
  if (!newSlug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a folder name' };
  const parent = dirname(folderPath);
  const currentSlug = basename(folderPath);
  try {
    let finalPath = folderPath;
    if (currentSlug !== newSlug) {
      const target = join(parent, newSlug);
      if (await exists(target)) return { ok: false, kind: 'exists', message: `A folder named "${newSlug}" already exists here` };
      await rename(folderPath, target);
      finalPath = target;
    }
    const metaPath = join(finalPath, FOLDER_META);
    if (newSlug === newName) {
      if (await exists(metaPath)) await rm(metaPath);
    } else {
      let meta: Record<string, unknown> = {};
      try { meta = JSON.parse(await readFile(metaPath, 'utf8')) as Record<string, unknown>; }
      catch { meta = {}; }
      meta.name = newName;
      await writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    }
    return { ok: true, path: finalPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const deleteFolder = async (folderPath: string): Promise<CrudResult> => {
  if (!(await exists(folderPath))) return { ok: false, kind: 'not-found', message: `Path does not exist: ${folderPath}` };
  try {
    await rm(folderPath, { recursive: true, force: true });
    return { ok: true, path: folderPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

// ---------------- Requests ----------------

export const createRequest = async (
  parentPath: string,
  input: NewRequestInput,
): Promise<CrudResult> => {
  if (trimmedNameInvalid(input.name)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const slug = slugify(input.name);
  if (!slug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a filename' };
  const filePath = join(parentPath, `${slug}${REQUEST_SUFFIX}`);
  if (await exists(filePath)) return { ok: false, kind: 'exists', message: `A request file "${slug}${REQUEST_SUFFIX}" already exists` };
  try {
    const body: Record<string, unknown> = {
      id: randomUUID(),
      name: input.name,
      type: input.type,
    };
    if (input.type === 'http') {
      body.method = input.method ?? 'GET';
      body.url = '';
    } else {
      body.url = '';
      body.graphql = { query: '', variables: '' };
    }
    await writeFile(filePath, JSON.stringify(body, null, 2), 'utf8');
    return { ok: true, path: filePath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const renameRequest = async (filePath: string, newName: string): Promise<CrudResult> => {
  if (trimmedNameInvalid(newName)) return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const newSlug = slugify(newName);
  if (!newSlug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters for a filename' };
  const parent = dirname(filePath);
  const currentBase = basename(filePath, REQUEST_SUFFIX);
  try {
    let finalPath = filePath;
    if (currentBase !== newSlug) {
      const target = join(parent, `${newSlug}${REQUEST_SUFFIX}`);
      if (await exists(target)) return { ok: false, kind: 'exists', message: `A request file "${newSlug}${REQUEST_SUFFIX}" already exists` };
      await rename(filePath, target);
      finalPath = target;
    }
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(await readFile(finalPath, 'utf8')) as Record<string, unknown>; }
    catch { body = {}; }
    body.name = newName;
    await writeFile(finalPath, JSON.stringify(body, null, 2), 'utf8');
    return { ok: true, path: finalPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const deleteRequest = async (filePath: string): Promise<CrudResult> => {
  if (!(await exists(filePath))) return { ok: false, kind: 'not-found', message: `Path does not exist: ${filePath}` };
  try {
    await rm(filePath);
    return { ok: true, path: filePath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};
