// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Request } from '@/shared/types';

const baseRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: '',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('resolveString', () => {
  it('returns the string unchanged when no placeholders are present', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('hello', {});
    expect(r).toEqual({ ok: true, value: 'hello' });
  });

  it('substitutes {{var}} from the env map', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{base}}/path', { base: 'https://api.example.com' });
    expect(r).toEqual({ ok: true, value: 'https://api.example.com/path' });
  });

  it('substitutes multiple variables', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}-{{b}}-{{a}}', { a: 'x', b: 'y' });
    expect(r).toEqual({ ok: true, value: 'x-y-x' });
  });

  it('reports missing variables', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}/{{b}}', { a: '1' });
    expect(r).toEqual({ ok: false, missing: ['b'] });
  });

  it('reports each missing variable once', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{a}}/{{a}}', {});
    expect(r).toEqual({ ok: false, missing: ['a'] });
  });

  it('treats whitespace inside {{ }} as not matching (no trim)', async () => {
    const { resolveString } = await import('@/main/variableResolver');
    const r = resolveString('{{ a }}', { a: '1' });
    expect(r).toEqual({ ok: true, value: '{{ a }}' });
  });
});

describe('resolveRequest', () => {
  it('resolves URL', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({ url: '{{base}}/x' }),
      { base: 'https://e.com' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.url).toBe('https://e.com/x');
  });

  it('resolves enabled params and headers', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        params: [{ key: 'q', value: '{{q}}', enabled: true }],
        headers: [{ key: 'X-{{h}}', value: 'v', enabled: true }],
      }),
      { q: 'hello', h: 'TraceId' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.params[0].value).toBe('hello');
    expect(r.resolved.headers[0].key).toBe('X-TraceId');
  });

  it('resolves bearer auth token', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({ url: 'https://e.com', auth: { type: 'bearer', token: '{{t}}' } }),
      { t: 'secret' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'bearer', token: 'secret' });
  });

  it('resolves basic auth username/password', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        auth: { type: 'basic', username: '{{u}}', password: '{{p}}' },
      }),
      { u: 'user', p: 'pw' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'basic', username: 'user', password: 'pw' });
  });

  it('resolves api-key key/value', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        auth: { type: 'api-key', key: '{{k}}', value: '{{v}}', in: 'header' },
      }),
      { k: 'X-Key', v: 'val' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.auth).toEqual({ type: 'api-key', key: 'X-Key', value: 'val', in: 'header' });
  });

  it('resolves body content', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        body: { type: 'json', content: '{"name":"{{n}}"}' },
      }),
      { n: 'alice' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.body).toEqual({ type: 'json', content: '{"name":"alice"}' });
  });

  it('returns missing list when any variable is unresolved', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: '{{base}}/{{path}}',
        headers: [{ key: 'X-Trace', value: '{{t}}', enabled: true }],
      }),
      { base: 'https://e.com' },
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.missing.sort()).toEqual(['path', 't']);
  });

  it('does not resolve disabled params and headers', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      baseRequest({
        url: 'https://e.com',
        params: [{ key: 'q', value: '{{missing}}', enabled: false }],
      }),
      {},
    );
    expect(r.ok).toBe(true);
  });

  it('resolves graphql query and variables', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      {
        id: 'g', name: 'G', type: 'graphql', method: 'POST',
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
        graphql: {
          query: 'query Hello { user(id: "{{uid}}") { name } }',
          variables: '{"id":"{{uid}}"}',
        },
      },
      { uid: '42' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.resolved.graphql?.query).toBe('query Hello { user(id: "42") { name } }');
    expect(r.resolved.graphql?.variables).toBe('{"id":"42"}');
  });

  it('reports missing variables that appear only in graphql fields', async () => {
    const { resolveRequest } = await import('@/main/variableResolver');
    const r = resolveRequest(
      {
        id: 'g', name: 'G', type: 'graphql', method: 'POST',
        url: 'https://e.com/graphql',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
        graphql: { query: '{{q}}', variables: '{}' },
      },
      {},
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.missing).toEqual(['q']);
  });
});
