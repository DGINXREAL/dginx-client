import { useEffect, useMemo } from 'react';
import type { GraphQLSchema, IntrospectionQuery } from 'graphql';
import type { Request } from '@/shared/types';
import type { IntrospectInput } from '@/shared/api';
import { makeCacheKey, useSchemaStore } from '@/renderer/state/schemaStore';

interface Args {
  request: Request;
  projectPath: string | null;
  envName: string | null;
  envVars: Record<string, string>;
  enabled: boolean;
}

interface Result {
  status: 'idle' | 'loading' | 'ready' | 'error';
  schema?: GraphQLSchema;
  introspection?: IntrospectionQuery;
  error?: string;
  refresh: () => void;
}

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

const noop = (): void => undefined;

const resolvePlaceholders = (
  text: string,
  vars: Record<string, string>,
): { ok: true; value: string } | { ok: false } => {
  let missing = false;
  const out = text.replace(PLACEHOLDER, (_m, name: string) => {
    const v = vars[name];
    if (v === undefined) { missing = true; return ''; }
    return v;
  });
  return missing ? { ok: false } : { ok: true, value: out };
};

export function useGraphqlSchema(args: Args): Result {
  const { request, projectPath, envName, envVars, enabled } = args;

  const resolved = useMemo(() => resolvePlaceholders(request.url, envVars), [request.url, envVars]);
  const cacheKey = useMemo(
    () => (resolved.ok ? makeCacheKey(projectPath, envName, resolved.value) : null),
    [resolved, projectPath, envName],
  );

  const entry = useSchemaStore((s) => (cacheKey ? s.entries.get(cacheKey) : undefined));
  const fetchIfMissing = useSchemaStore((s) => s.fetchIfMissing);
  const refresh = useSchemaStore((s) => s.refresh);

  const input: IntrospectInput | null = useMemo(() => {
    if (!enabled || !cacheKey) return null;
    return {
      url: request.url,
      headers: request.headers,
      auth: request.auth,
      verifySsl: request.verifySsl,
      projectPath,
      envName,
    };
  }, [enabled, cacheKey, request.url, request.headers, request.auth, request.verifySsl, projectPath, envName]);

  useEffect(() => {
    if (cacheKey && input) void fetchIfMissing(cacheKey, input);
  }, [cacheKey, input, fetchIfMissing]);

  if (!enabled || !cacheKey) return { status: 'idle', refresh: noop };
  if (!entry) return { status: 'loading', refresh: () => { if (input) void refresh(cacheKey, input); } };
  switch (entry.status) {
    case 'loading':
      return { status: 'loading', refresh: () => { if (input) void refresh(cacheKey, input); } };
    case 'error':
      return { status: 'error', error: entry.error, refresh: () => { if (input) void refresh(cacheKey, input); } };
    case 'ready':
      return {
        status: 'ready',
        schema: entry.schema,
        introspection: entry.introspection,
        refresh: () => { if (input) void refresh(cacheKey, input); },
      };
  }
}
