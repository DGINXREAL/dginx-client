// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MockAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import type { Request } from '@/shared/types';

const baseRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: 'https://example.test/path',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('httpExecutor', () => {
  let agent: MockAgent;
  let prevDispatcher: ReturnType<typeof getGlobalDispatcher>;

  beforeEach(() => {
    prevDispatcher = getGlobalDispatcher();
    agent = new MockAgent();
    agent.disableNetConnect();
    setGlobalDispatcher(agent);
  });

  afterEach(async () => {
    await agent.close();
    setGlobalDispatcher(prevDispatcher);
  });

  it('GET returns status, body, headers, timing', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/path', method: 'GET' })
      .reply(200, { hello: 'world' }, { headers: { 'content-type': 'application/json' } });

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest());
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.status).toBe(200);
    expect(r.body).toContain('"hello"');
    expect(r.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value).toMatch(/json/);
    expect(typeof r.timeMs).toBe('number');
    expect(r.sizeBytes).toBeGreaterThan(0);
    expect(r.isBinary).toBe(false);
  });

  it('POST with JSON body sends the body', async () => {
    let receivedBody = '';
    agent.get('https://example.test')
      .intercept({ path: '/post', method: 'POST' })
      .reply(201, (opts) => { receivedBody = String(opts.body); return ''; });

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      method: 'POST', url: 'https://example.test/post',
      body: { type: 'json', content: '{"x":1}' },
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.status).toBe(201);
    expect(receivedBody).toBe('{"x":1}');
  });

  it('appends enabled query params', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/q?a=1&c=3', method: 'GET' })
      .reply(200, '');

    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      url: 'https://example.test/q',
      params: [
        { key: 'a', value: '1', enabled: true },
        { key: 'b', value: '2', enabled: false },
        { key: 'c', value: '3', enabled: true },
      ],
    }));
    expect(r.ok).toBe(true);
  });

  it('sends enabled headers', async () => {
    let received: Record<string, string> = {};
    agent.get('https://example.test')
      .intercept({ path: '/h', method: 'GET' })
      .reply(200, (opts) => { received = (opts.headers ?? {}) as Record<string, string>; return ''; });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/h',
      headers: [
        { key: 'X-Trace', value: 't1', enabled: true },
        { key: 'X-Skip',  value: 's',  enabled: false },
      ],
    }));
    expect(received['x-trace']).toBe('t1');
    expect(received['x-skip']).toBeUndefined();
  });

  it('applies bearer auth', async () => {
    let auth = '';
    agent.get('https://example.test')
      .intercept({ path: '/b', method: 'GET' })
      .reply(200, (opts) => {
        const headers = (opts.headers ?? {}) as Record<string, string>;
        auth = headers['authorization'] ?? '';
        return '';
      });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/b',
      auth: { type: 'bearer', token: 'abc' },
    }));
    expect(auth).toBe('Bearer abc');
  });

  it('applies basic auth (base64-encoded)', async () => {
    let auth = '';
    agent.get('https://example.test')
      .intercept({ path: '/b', method: 'GET' })
      .reply(200, (opts) => {
        const headers = (opts.headers ?? {}) as Record<string, string>;
        auth = headers['authorization'] ?? '';
        return '';
      });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/b',
      auth: { type: 'basic', username: 'user', password: 'pw' },
    }));
    expect(auth).toBe('Basic ' + Buffer.from('user:pw').toString('base64'));
  });

  it('applies api-key in header', async () => {
    let received: Record<string, string> = {};
    agent.get('https://example.test')
      .intercept({ path: '/k', method: 'GET' })
      .reply(200, (opts) => { received = (opts.headers ?? {}) as Record<string, string>; return ''; });

    const { execute } = await import('@/main/httpExecutor');
    await execute(baseRequest({
      url: 'https://example.test/k',
      auth: { type: 'api-key', key: 'X-API-Key', value: 'secret', in: 'header' },
    }));
    expect(received['x-api-key']).toBe('secret');
  });

  it('applies api-key in query', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/k?key=secret', method: 'GET' })
      .reply(200, '');
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({
      url: 'https://example.test/k',
      auth: { type: 'api-key', key: 'key', value: 'secret', in: 'query' },
    }));
    expect(r.ok).toBe(true);
  });

  it('returns network error on intercept-not-matched', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/exists', method: 'GET' })
      .reply(200, '');
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'https://example.test/missing' }));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('network');
  });

  it('returns invalid-url for unparseable URL', async () => {
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'not a url' }));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('invalid-url');
  });

  it('flags binary content-type', async () => {
    agent.get('https://example.test')
      .intercept({ path: '/img', method: 'GET' })
      .reply(200, 'binary-bytes-here', { headers: { 'content-type': 'image/png' } });
    const { execute } = await import('@/main/httpExecutor');
    const r = await execute(baseRequest({ url: 'https://example.test/img' }));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.isBinary).toBe(true);
  });
});
