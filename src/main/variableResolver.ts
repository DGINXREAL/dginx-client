import type { Auth, Body, KeyValue, Request } from '@/shared/types';

export type StringResolution =
  | { ok: true; value: string }
  | { ok: false; missing: string[] };

export type RequestResolution =
  | { ok: true; resolved: Request }
  | { ok: false; missing: string[] };

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

export const resolveString = (template: string, vars: Record<string, string>): StringResolution => {
  const missing = new Set<string>();
  const value = template.replace(PLACEHOLDER, (_, name: string) => {
    if (name in vars) return vars[name];
    missing.add(name);
    return `{{${name}}}`;
  });
  if (missing.size > 0) return { ok: false, missing: Array.from(missing) };
  return { ok: true, value };
};

interface Acc {
  missing: Set<string>;
}

const resolveOrCollect = (template: string, vars: Record<string, string>, acc: Acc): string => {
  const r = resolveString(template, vars);
  if (r.ok) return r.value;
  for (const m of r.missing) acc.missing.add(m);
  return template;
};

const resolveKeyValue = (rows: KeyValue[], vars: Record<string, string>, acc: Acc): KeyValue[] =>
  rows.map((row) => {
    if (!row.enabled) return row;
    return {
      ...row,
      key: resolveOrCollect(row.key, vars, acc),
      value: resolveOrCollect(row.value, vars, acc),
    };
  });

const resolveAuth = (auth: Auth, vars: Record<string, string>, acc: Acc): Auth => {
  switch (auth.type) {
    case 'none': return auth;
    case 'bearer':
      return { type: 'bearer', token: resolveOrCollect(auth.token, vars, acc) };
    case 'basic':
      return {
        type: 'basic',
        username: resolveOrCollect(auth.username, vars, acc),
        password: resolveOrCollect(auth.password, vars, acc),
      };
    case 'api-key':
      return {
        type: 'api-key',
        key: resolveOrCollect(auth.key, vars, acc),
        value: resolveOrCollect(auth.value, vars, acc),
        in: auth.in,
      };
  }
};

const resolveBody = (body: Body, vars: Record<string, string>, acc: Acc): Body => {
  switch (body.type) {
    case 'none': return body;
    case 'json':
    case 'text':
      return { type: body.type, content: resolveOrCollect(body.content, vars, acc) };
  }
};

const resolveGraphql = (
  graphql: Request['graphql'] | undefined,
  vars: Record<string, string>,
  acc: Acc,
): Request['graphql'] | undefined => {
  if (!graphql) return graphql;
  return {
    query: resolveOrCollect(graphql.query, vars, acc),
    variables: resolveOrCollect(graphql.variables, vars, acc),
  };
};

export const resolveRequest = (req: Request, vars: Record<string, string>): RequestResolution => {
  const acc: Acc = { missing: new Set() };
  const resolved: Request = {
    ...req,
    url: resolveOrCollect(req.url, vars, acc),
    params: resolveKeyValue(req.params, vars, acc),
    headers: resolveKeyValue(req.headers, vars, acc),
    auth: resolveAuth(req.auth, vars, acc),
    body: resolveBody(req.body, vars, acc),
    graphql: resolveGraphql(req.graphql, vars, acc),
  };
  if (acc.missing.size > 0) return { ok: false, missing: Array.from(acc.missing) };
  return { ok: true, resolved };
};
