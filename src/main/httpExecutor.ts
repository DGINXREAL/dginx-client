import { Agent, request as undiciRequest } from 'undici';
import type { Auth, Header, KeyValue, Request, RunResult } from '@/shared/types';

let insecureAgent: Agent | null = null;
const getInsecureAgent = (): Agent => {
  if (!insecureAgent) {
    insecureAgent = new Agent({ connect: { rejectUnauthorized: false } });
  }
  return insecureAgent;
};

const isBinaryContentType = (ct: string): boolean => {
  const lower = ct.toLowerCase();
  if (lower.startsWith('image/')) return true;
  if (lower.startsWith('audio/')) return true;
  if (lower.startsWith('video/')) return true;
  if (lower.startsWith('application/octet-stream')) return true;
  if (lower.startsWith('application/pdf')) return true;
  if (lower.startsWith('application/zip')) return true;
  return false;
};

const enabled = (rows: KeyValue[]): KeyValue[] => rows.filter((r) => r.enabled && r.key !== '');

const applyAuthToHeaders = (auth: Auth, headers: Record<string, string>): void => {
  switch (auth.type) {
    case 'bearer':
      if (auth.token) headers['authorization'] = `Bearer ${auth.token}`;
      break;
    case 'basic': {
      const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
      headers['authorization'] = `Basic ${encoded}`;
      break;
    }
    case 'api-key':
      if (auth.in === 'header' && auth.key) headers[auth.key.toLowerCase()] = auth.value;
      break;
    case 'none':
      break;
  }
};

const applyAuthToUrl = (auth: Auth, url: URL): void => {
  if (auth.type === 'api-key' && auth.in === 'query' && auth.key) {
    url.searchParams.set(auth.key, auth.value);
  }
};

const buildBodyAndContentType = (req: Request): { body?: string; contentType?: string } => {
  if (req.body.type === 'none') return {};
  if (req.body.type === 'json') return { body: req.body.content, contentType: 'application/json' };
  return { body: req.body.content, contentType: 'text/plain;charset=utf-8' };
};

const flattenHeaders = (raw: Record<string, string | string[] | undefined>): Header[] => {
  const out: Header[] = [];
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) out.push({ name, value: v });
    else out.push({ name, value });
  }
  return out;
};

const findHeader = (headers: Record<string, string | string[] | undefined>, name: string): string => {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== target) continue;
    if (v === undefined) return '';
    return Array.isArray(v) ? v[0] ?? '' : v;
  }
  return '';
};

export const execute = async (req: Request): Promise<RunResult> => {
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return { ok: false, kind: 'invalid-url', message: `Invalid URL: ${req.url}` };
  }

  for (const p of enabled(req.params)) {
    url.searchParams.append(p.key, p.value);
  }
  applyAuthToUrl(req.auth, url);

  const headers: Record<string, string> = {};
  for (const h of enabled(req.headers)) {
    headers[h.key.toLowerCase()] = h.value;
  }
  applyAuthToHeaders(req.auth, headers);

  const { body, contentType } = buildBodyAndContentType(req);
  if (body !== undefined && contentType && !headers['content-type']) {
    headers['content-type'] = contentType;
  }

  const start = performance.now();
  try {
    const resp = await undiciRequest(url.toString(), {
      method: req.method ?? 'GET',
      headers,
      body,
      ...(req.verifySsl === false ? { dispatcher: getInsecureAgent() } : {}),
    });
    const text = await resp.body.text();
    const timeMs = Math.round(performance.now() - start);
    const ct = findHeader(resp.headers, 'content-type');
    const sizeBytes = Buffer.byteLength(text, 'utf8');
    return {
      ok: true,
      status: resp.statusCode,
      statusText: '',
      headers: flattenHeaders(resp.headers),
      body: text,
      isBinary: isBinaryContentType(ct),
      timeMs,
      sizeBytes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(message)) return { ok: false, kind: 'aborted', message };
    if (/timeout|ETIMEDOUT/i.test(message)) return { ok: false, kind: 'timeout', message };
    if (/CERT|TLS|SSL/i.test(message)) return { ok: false, kind: 'tls', message };
    return { ok: false, kind: 'network', message };
  }
};
