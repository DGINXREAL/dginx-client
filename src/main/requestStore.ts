import { readFile, writeFile, access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type {
  Request,
  KeyValue,
  Auth,
  Body,
  RequestType,
  HttpMethod,
  CrudErrorKind,
  RunResult,
  Header,
  RunErrorKind,
} from '@/shared/types';

export type ReadRequestResult =
  | { ok: true; request: Request }
  | { ok: false; kind: CrudErrorKind; message: string };

export type UpdateRequestResult =
  | { ok: true; path: string }
  | { ok: false; kind: CrudErrorKind; message: string };

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

const REQUEST_TYPES = new Set(['http', 'graphql']);
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

const isKeyValue = (v: unknown): v is KeyValue =>
  typeof v === 'object' && v !== null
  && typeof (v as KeyValue).key === 'string'
  && typeof (v as KeyValue).value === 'string'
  && typeof (v as KeyValue).enabled === 'boolean';

const coerceKeyValueArray = (v: unknown): KeyValue[] =>
  Array.isArray(v) ? v.filter(isKeyValue) : [];

const coerceAuth = (v: unknown): Auth => {
  if (typeof v !== 'object' || v === null) return { type: 'none' };
  const a = v as { type?: unknown };
  switch (a.type) {
    case 'bearer': {
      const token = (v as { token?: unknown }).token;
      return { type: 'bearer', token: typeof token === 'string' ? token : '' };
    }
    case 'basic': {
      const username = (v as { username?: unknown }).username;
      const password = (v as { password?: unknown }).password;
      return {
        type: 'basic',
        username: typeof username === 'string' ? username : '',
        password: typeof password === 'string' ? password : '',
      };
    }
    case 'api-key': {
      const key = (v as { key?: unknown }).key;
      const value = (v as { value?: unknown }).value;
      const inField = (v as { in?: unknown }).in;
      return {
        type: 'api-key',
        key: typeof key === 'string' ? key : '',
        value: typeof value === 'string' ? value : '',
        in: inField === 'query' ? 'query' : 'header',
      };
    }
    default:
      return { type: 'none' };
  }
};

const coerceBody = (v: unknown): Body => {
  if (typeof v !== 'object' || v === null) return { type: 'none' };
  const b = v as { type?: unknown; content?: unknown };
  if (b.type === 'json' || b.type === 'text') {
    return { type: b.type, content: typeof b.content === 'string' ? b.content : '' };
  }
  return { type: 'none' };
};

const isHeader = (v: unknown): v is Header =>
  typeof v === 'object' && v !== null
  && typeof (v as Header).name === 'string'
  && typeof (v as Header).value === 'string';

const coerceRunResult = (v: unknown): RunResult | undefined => {
  if (typeof v !== 'object' || v === null) return undefined;
  const r = v as Record<string, unknown>;
  if (r.ok === true) {
    const headers = Array.isArray(r.headers) ? r.headers.filter(isHeader) : [];
    return {
      ok: true,
      status: typeof r.status === 'number' ? r.status : 0,
      statusText: typeof r.statusText === 'string' ? r.statusText : '',
      headers,
      body: typeof r.body === 'string' ? r.body : '',
      isBinary: typeof r.isBinary === 'boolean' ? r.isBinary : false,
      timeMs: typeof r.timeMs === 'number' ? r.timeMs : 0,
      sizeBytes: typeof r.sizeBytes === 'number' ? r.sizeBytes : 0,
    };
  } else if (r.ok === false) {
    const validKinds: Set<RunErrorKind> = new Set(['network', 'timeout', 'invalid-url', 'tls', 'aborted', 'unknown']);
    const kind = validKinds.has(r.kind as RunErrorKind) ? (r.kind as RunErrorKind) : 'unknown';
    return {
      ok: false,
      kind,
      message: typeof r.message === 'string' ? r.message : '',
    };
  }
  return undefined;
};

const fillDefaults = (raw: unknown): Request => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const type: RequestType = REQUEST_TYPES.has(r.type as string) ? (r.type as RequestType) : 'http';
  const method: HttpMethod | undefined = HTTP_METHODS.has(r.method as string)
    ? (r.method as HttpMethod)
    : type === 'http' ? 'GET' : undefined;
  const graphql =
    type === 'graphql' && typeof r.graphql === 'object' && r.graphql !== null
      ? {
        query: typeof (r.graphql as { query?: unknown }).query === 'string' ? (r.graphql as { query: string }).query : '',
        variables: typeof (r.graphql as { variables?: unknown }).variables === 'string' ? (r.graphql as { variables: string }).variables : '',
      }
      : undefined;
  const lastResponse = coerceRunResult(r.lastResponse);
  return {
    id: typeof r.id === 'string' && r.id ? r.id : randomUUID(),
    name: typeof r.name === 'string' ? r.name : '',
    type,
    ...(method ? { method } : {}),
    url: typeof r.url === 'string' ? r.url : '',
    params: coerceKeyValueArray(r.params),
    headers: coerceKeyValueArray(r.headers),
    auth: coerceAuth(r.auth),
    body: coerceBody(r.body),
    ...(r.verifySsl === false ? { verifySsl: false } : {}),
    ...(graphql ? { graphql } : {}),
    ...(lastResponse !== undefined ? { lastResponse } : {}),
  };
};

export const readRequest = async (path: string): Promise<ReadRequestResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    const raw = await readFile(path, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, kind: 'fs', message: `Invalid JSON: ${msg}` };
    }
    return { ok: true, request: fillDefaults(parsed) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'fs', message };
  }
};

export const updateRequest = async (path: string, request: Request): Promise<UpdateRequestResult> => {
  if (!(await exists(path))) {
    return { ok: false, kind: 'not-found', message: `Path does not exist: ${path}` };
  }
  try {
    await writeFile(path, JSON.stringify(request, null, 2), 'utf8');
    return { ok: true, path };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'fs', message };
  }
};
