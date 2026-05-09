// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('requestStore', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dginx-req-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  describe('readRequest', () => {
    it('fills defaults for a partial file', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ id: 'x', name: 'X', type: 'http', method: 'GET', url: 'https://e.com' }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.request).toMatchObject({
        id: 'x', name: 'X', type: 'http', method: 'GET', url: 'https://e.com',
        params: [], headers: [],
        auth: { type: 'none' },
        body: { type: 'none' },
      });
    });

    it('preserves existing fields', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({
        id: 'x', name: 'X', type: 'http', method: 'POST', url: 'https://e.com',
        params: [{ key: 'a', value: '1', enabled: true }],
        headers: [{ key: 'X-Trace', value: 't', enabled: true }],
        auth: { type: 'bearer', token: 'abc' },
        body: { type: 'json', content: '{}' },
      }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(r.request.params).toEqual([{ key: 'a', value: '1', enabled: true }]);
      expect(r.request.headers).toEqual([{ key: 'X-Trace', value: 't', enabled: true }]);
      expect(r.request.auth).toEqual({ type: 'bearer', token: 'abc' });
      expect(r.request.body).toEqual({ type: 'json', content: '{}' });
    });

    it('mints an id if one is missing', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ name: 'X', type: 'http', url: '' }));
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error('expected ok');
      expect(typeof r.request.id).toBe('string');
      expect(r.request.id.length).toBeGreaterThan(0);
    });

    it('returns not-found when the file does not exist', async () => {
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(join(dir, 'nope.req.json'));
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });

    it('returns invalid for corrupt JSON', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, 'not json');
      const { readRequest } = await import('@/main/requestStore');
      const r = await readRequest(path);
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('fs');
    });
  });

  describe('updateRequest', () => {
    it('writes the full request to disk', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({ id: 'x', name: 'X', type: 'http', method: 'GET', url: '' }));
      const { updateRequest } = await import('@/main/requestStore');
      const r = await updateRequest(path, {
        id: 'x',
        name: 'X',
        type: 'http',
        method: 'POST',
        url: 'https://e.com',
        params: [{ key: 'a', value: '1', enabled: true }],
        headers: [],
        auth: { type: 'bearer', token: 'abc' },
        body: { type: 'json', content: '{}' },
      });
      expect(r.ok).toBe(true);
      const file = JSON.parse(readFileSync(path, 'utf8'));
      expect(file.method).toBe('POST');
      expect(file.url).toBe('https://e.com');
      expect(file.params).toEqual([{ key: 'a', value: '1', enabled: true }]);
      expect(file.auth).toEqual({ type: 'bearer', token: 'abc' });
      expect(file.body).toEqual({ type: 'json', content: '{}' });
    });

    it('overwrites unrelated fields atomically (no merge)', async () => {
      const path = join(dir, 'r.req.json');
      writeFileSync(path, JSON.stringify({
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        legacyField: 'should be removed',
      }));
      const { updateRequest } = await import('@/main/requestStore');
      await updateRequest(path, {
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        params: [], headers: [],
        auth: { type: 'none' }, body: { type: 'none' },
      });
      const file = JSON.parse(readFileSync(path, 'utf8'));
      expect(file.legacyField).toBeUndefined();
    });

    it('returns not-found when the file does not exist', async () => {
      const { updateRequest } = await import('@/main/requestStore');
      const r = await updateRequest(join(dir, 'nope.req.json'), {
        id: 'x', name: 'X', type: 'http', method: 'GET', url: '',
        params: [], headers: [], auth: { type: 'none' }, body: { type: 'none' },
      });
      expect(r.ok).toBe(false);
      if (r.ok) throw new Error('expected error');
      expect(r.kind).toBe('not-found');
    });
  });
});
