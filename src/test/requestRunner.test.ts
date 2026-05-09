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

    const { run } = await import('@/main/requestRunner');
    const req = makeRequest();
    const r = await run('/p.req.json', req);
    expect(r).toEqual(goodResult);
    expect(updateRequest).toHaveBeenCalledTimes(1);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(goodResult);
    expect(written.url).toBe(req.url);
  });

  it('persists failed result too', async () => {
    const errResult: RunResult = { ok: false, kind: 'network', message: 'boom' };
    vi.doMock('@/main/httpExecutor', () => ({ execute: vi.fn().mockResolvedValue(errResult) }));
    const updateRequest = vi.fn().mockResolvedValue({ ok: true, path: '/p.req.json' });
    vi.doMock('@/main/requestStore', () => ({ updateRequest }));

    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest());
    expect(r).toEqual(errResult);
    const written = updateRequest.mock.calls[0][1] as Request;
    expect(written.lastResponse).toEqual(errResult);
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
    const { run } = await import('@/main/requestRunner');
    const r = await run('/p.req.json', makeRequest());
    expect(r).toEqual(goodResult);
  });
});
