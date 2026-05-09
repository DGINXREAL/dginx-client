import { mkdir, readFile, writeFile, rename, rm, access } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import type { CrudResult, Environment, CrudErrorKind } from '@/shared/types';

const ENV_DIR = 'environments';
const ENV_SUFFIX = '.env.json';

export type ReadEnvResult =
  | { ok: true; environment: Environment }
  | { ok: false; kind: CrudErrorKind; message: string };

const slugify = (raw: string): string =>
  raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

const errorFromException = (
  err: unknown,
): { kind: 'fs' | 'not-found' | 'permission'; message: string } => {
  const message = err instanceof Error ? err.message : String(err);
  if (/ENOENT/.test(message)) return { kind: 'not-found', message };
  if (/EACCES|EPERM/.test(message)) return { kind: 'permission', message };
  return { kind: 'fs', message };
};

const coerceEnvironment = (raw: unknown): Environment => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name : '';
  const rawVars = typeof r.variables === 'object' && r.variables !== null
    ? (r.variables as Record<string, unknown>) : {};
  const variables: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawVars)) {
    if (typeof v === 'string') variables[k] = v;
  }
  return { name, variables };
};

export const readEnvironment = async (path: string): Promise<ReadEnvResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    const raw = await readFile(path, 'utf8');
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      return { ok: false, kind: 'fs', message: `Invalid JSON: ${m}` };
    }
    return { ok: true, environment: coerceEnvironment(parsed) };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const updateEnvironment = async (path: string, env: Environment): Promise<CrudResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await writeFile(path, JSON.stringify(env, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const createEnvironment = async (projectPath: string, name: string): Promise<CrudResult> => {
  if (name.trim() === '') return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const slug = slugify(name);
  if (!slug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters' };
  const dir = join(projectPath, ENV_DIR);
  const path = join(dir, `${slug}${ENV_SUFFIX}`);
  if (await exists(path)) {
    return { ok: false, kind: 'exists', message: `An environment named "${slug}" already exists` };
  }
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path, JSON.stringify({ name, variables: {} }, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const renameEnvironment = async (path: string, newName: string): Promise<CrudResult> => {
  if (newName.trim() === '') return { ok: false, kind: 'invalid-name', message: 'Name cannot be empty' };
  const newSlug = slugify(newName);
  if (!newSlug) return { ok: false, kind: 'invalid-name', message: 'Name has no valid characters' };
  const parent = dirname(path);
  const currentBase = basename(path, ENV_SUFFIX);
  try {
    let finalPath = path;
    if (currentBase !== newSlug) {
      const target = join(parent, `${newSlug}${ENV_SUFFIX}`);
      if (await exists(target)) {
        return { ok: false, kind: 'exists', message: `An environment named "${newSlug}" already exists` };
      }
      await rename(path, target);
      finalPath = target;
    }
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(await readFile(finalPath, 'utf8')) as Record<string, unknown>; }
    catch { body = {}; }
    body.name = newName;
    if (body.variables === undefined) body.variables = {};
    await writeFile(finalPath, JSON.stringify(body, null, 2), 'utf8');
    return { ok: true, path: finalPath };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const deleteEnvironment = async (path: string): Promise<CrudResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await rm(path);
    return { ok: true, path };
  } catch (err) {
    return { ok: false, ...errorFromException(err) };
  }
};

export const loadEnvVars = async (projectPath: string, envName: string): Promise<Record<string, string>> => {
  const slug = slugify(envName);
  if (!slug) return {};
  const path = join(projectPath, ENV_DIR, `${slug}${ENV_SUFFIX}`);
  const r = await readEnvironment(path);
  if (!r.ok) return {};
  return r.environment.variables;
};
