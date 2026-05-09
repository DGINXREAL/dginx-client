import { getIntrospectionQuery, type IntrospectionQuery } from 'graphql';
import { execute } from '@/main/httpExecutor';
import { resolveRequest } from '@/main/variableResolver';
import { loadEnvVars } from '@/main/environmentStore';
import type { Auth, KeyValue, Request } from '@/shared/types';

export type IntrospectErrorKind =
  | 'unresolved-variable'
  | 'network'
  | 'invalid-response'
  | 'graphql-errors'
  | 'unknown';

export type IntrospectResult =
  | { ok: true; introspection: IntrospectionQuery }
  | { ok: false; kind: IntrospectErrorKind; message: string };

export interface IntrospectInput {
  url: string;
  headers: KeyValue[];
  auth: Auth;
  verifySsl?: boolean;
  projectPath: string | null;
  envName: string | null;
}

export const introspectSchema = async (input: IntrospectInput): Promise<IntrospectResult> => {
  const introspectionQuery = getIntrospectionQuery();
  const synth: Request = {
    id: '__introspection',
    name: '__introspection',
    type: 'http',
    method: 'POST',
    url: input.url,
    params: [],
    headers: input.headers,
    auth: input.auth,
    body: { type: 'json', content: JSON.stringify({ query: introspectionQuery }) },
    ...(input.verifySsl === false ? { verifySsl: false } : {}),
  };

  const vars = input.projectPath && input.envName
    ? await loadEnvVars(input.projectPath, input.envName)
    : {};
  const resolved = resolveRequest(synth, vars);
  if (!resolved.ok) {
    return {
      ok: false,
      kind: 'unresolved-variable',
      message: `Unresolved variable${resolved.missing.length > 1 ? 's' : ''}: ${resolved.missing.join(', ')}`,
    };
  }

  const result = await execute(resolved.resolved);
  if (!result.ok) {
    return { ok: false, kind: 'network', message: result.message };
  }

  let parsed: { data?: { __schema?: unknown }; errors?: unknown[] };
  try {
    parsed = JSON.parse(result.body) as typeof parsed;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, kind: 'invalid-response', message: `Response was not JSON: ${message}` };
  }

  if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
    return { ok: false, kind: 'graphql-errors', message: JSON.stringify(parsed.errors) };
  }
  if (!parsed.data || typeof parsed.data !== 'object' || !('__schema' in parsed.data)) {
    return { ok: false, kind: 'invalid-response', message: 'Response did not contain __schema' };
  }

  return { ok: true, introspection: parsed.data as IntrospectionQuery };
};
