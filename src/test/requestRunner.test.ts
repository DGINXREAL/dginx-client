// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, RunResult } from '@/shared/types';

const makeRequest = (over: Partial<Request> = {}): Request => ({
  id: 'r', name: 'R', type: 'http', method: 'GET',
  url: 'https://example.test',
  params: [], headers: [],
  auth: { type: 'none' }, body: { type: 'none' },
  ...over,
});

describe('requestRunner.run', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('executes the request and persists lastResponse to the file', async () => {
    const goodResult: RunResult = {
      ok: true, status: 200, statusText: '',
      headers: [], body: 'hi',
      isBinary: false, timeMs: 1, sizeBytes: 2,
    };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(goodResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const req = makeRequest();
    const r = await run('/p.req.json', req, null, null);
    expect(r).toEqual(goodResult);
    expect(updateRequest).toHaveBeenCalledTimes(1);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(goodResult);
  });

  it('persists failed result too', async () => {
    const errResult: RunResult = { ok: false, kind: 'network', message: 'boom' };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(errResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));

    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest(), null, null);
    expect(r).toEqual(errResult);
  });

  it('returns the run result even if the file write fails', async () => {
    const goodResult: RunResult = {
      ok: true, status: 200, statusText: '',
      headers: [], body: '', isBinary: false, timeMs: 1, sizeBytes: 0,
    };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(goodResult) }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: false, kind: 'fs', message: 'disk full' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({ loadEnvVars: vi.fn().mockResolvedValue({}) }));
    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest(), null, null);
    expect(r).toEqual(goodResult);
  });

  it('resolves variables before executing when env is active', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true, status: 200, statusText: '', headers: [], body: '',
      isBinary: false, timeMs: 1, sizeBytes: 0,
    });
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    vi.doMock('@/main/requestStore', () => ({
      updateRequest: vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' }),
    }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({ base: 'https://e.com' }),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    await run('/p.req.json', req, '/ws/proj', 'dev');
    expect(execute).toHaveBeenCalledTimes(1);
    expect((execute.mock.calls[0][0] as Request).url).toBe('https://e.com/x');
  });

  it('returns unresolved-variable error when a placeholder is missing', async () => {
    const execute = vi.fn();
    vi.doMock('@/main/httpExecutor', () => ({ execute }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({}),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    const r = await run('/p.req.json', req, '/ws/proj', 'dev');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(r.kind).toBe('unresolved-variable');
    expect(r.message).toContain('base');
    expect(execute).not.toHaveBeenCalled();
    const written = updateRequest.mock.calls[0][1] as Request;
    expect((written.lastResponse as RunResult).ok).toBe(false);
  });

  it('persists the original (unresolved) request, not the resolved copy', async () => {
    vi.doMock('@/main/httpExecutor', () => ({
      execute: vi.fn().mockResolvedValue({
        ok: true, status: 200, statusText: '', headers: [], body: '',
        isBinary: false, timeMs: 1, sizeBytes: 0,
      }),
    }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));
    vi.doMock('@/main/environmentStore', () => ({
      loadEnvVars: vi.fn().mockResolvedValue({ base: 'https://e.com' }),
    }));
    const { run } = await import('@/main/requestRunner');
    const req = makeRequest({ url: '{{base}}/x' });
    await run('/p.req.json', req, '/ws/proj', 'dev');
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.url).toBe('{{base}}/x');
  });
});
