import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('schemaStore', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.doUnmock('@/renderer/lib/api');
    vi.doUnmock('graphql');
    const mod = await import('@/renderer/state/schemaStore');
    mod.useSchemaStore.setState({ entries: new Map(), order: [], inFlight: new Map() });
  });

  it('makeCacheKey joins project, env, url with pipes', async () => {
    const { makeCacheKey } = await import('@/renderer/state/schemaStore');
    expect(makeCacheKey('/p', 'dev', 'https://api/graphql'))
      .toBe('/p|dev|https://api/graphql');
  });

  it('makeCacheKey treats null project/env as empty strings', async () => {
    const { makeCacheKey } = await import('@/renderer/state/schemaStore');
    expect(makeCacheKey(null, null, 'https://api/graphql'))
      .toBe('||https://api/graphql');
  });

  it('getEntry returns undefined for unknown key', async () => {
    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    expect(useSchemaStore.getState().getEntry('nope')).toBeUndefined();
  });

  it('fetchIfMissing transitions loading → ready and stores introspection + schema', async () => {
    const fakeIntrospection = { __schema: {} } as never;
    const fakeSchema = { fake: true } as never;
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: fakeIntrospection });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => fakeSchema) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await useSchemaStore.getState().fetchIfMissing('k1', input);
    const entry = useSchemaStore.getState().getEntry('k1');
    expect(entry).toEqual({ status: 'ready', introspection: fakeIntrospection, schema: fakeSchema });
    expect(introspect).toHaveBeenCalledTimes(1);
  });

  it('fetchIfMissing stores an error entry when introspect fails', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: false, kind: 'network', message: 'boom' });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    await useSchemaStore.getState().fetchIfMissing('k2', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(useSchemaStore.getState().getEntry('k2')).toEqual({ status: 'error', error: 'network: boom' });
  });

  it('fetchIfMissing stores an error entry when buildClientSchema throws', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => { throw new Error('bad shape'); }) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    await useSchemaStore.getState().fetchIfMissing('k3', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(useSchemaStore.getState().getEntry('k3')).toEqual({ status: 'error', error: 'bad shape' });
  });

  it('fetchIfMissing dedupes concurrent calls for the same key', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await Promise.all([
      useSchemaStore.getState().fetchIfMissing('k4', input),
      useSchemaStore.getState().fetchIfMissing('k4', input),
      useSchemaStore.getState().fetchIfMissing('k4', input),
    ]);
    expect(introspect).toHaveBeenCalledTimes(1);
  });

  it('fetchIfMissing is a no-op when entry already ready', async () => {
    const introspect = vi.fn();
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    useSchemaStore.setState((s) => {
      s.entries.set('k5', { status: 'ready', introspection: {} as never, schema: {} as never });
      return { entries: s.entries };
    });
    await useSchemaStore.getState().fetchIfMissing('k5', {
      url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null,
    });
    expect(introspect).not.toHaveBeenCalled();
  });

  it('fetchIfMissing retries after introspect failure', async () => {
    const introspect = vi.fn()
      .mockResolvedValueOnce({ ok: false, kind: 'network', message: 'boom' })
      .mockResolvedValueOnce({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({ ok: true } as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await useSchemaStore.getState().fetchIfMissing('k6', input);
    expect(useSchemaStore.getState().getEntry('k6')?.status).toBe('error');
    await useSchemaStore.getState().fetchIfMissing('k6', input);
    expect(introspect).toHaveBeenCalledTimes(2);
    expect(useSchemaStore.getState().getEntry('k6')?.status).toBe('ready');
  });

  it('refresh refetches even when cached ready', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    await useSchemaStore.getState().fetchIfMissing('k', input);
    await useSchemaStore.getState().refresh('k', input);
    expect(introspect).toHaveBeenCalledTimes(2);
  });

  it('LRU evicts oldest entry when over cap (16)', async () => {
    const introspect = vi.fn().mockResolvedValue({ ok: true, introspection: { __schema: {} } });
    vi.doMock('@/renderer/lib/api', () => ({ api: { schema: { introspect } } }));
    vi.doMock('graphql', async () => {
      const actual = await vi.importActual<typeof import('graphql')>('graphql');
      return { ...actual, buildClientSchema: vi.fn(() => ({} as never)) };
    });

    const { useSchemaStore } = await import('@/renderer/state/schemaStore');
    const input = { url: 'u', headers: [], auth: { type: 'none' as const }, projectPath: null, envName: null };
    for (let i = 0; i < 17; i++) await useSchemaStore.getState().fetchIfMissing(`k${i}`, input);
    expect(useSchemaStore.getState().getEntry('k0')).toBeUndefined();
    expect(useSchemaStore.getState().getEntry('k16')).toBeDefined();
    expect(useSchemaStore.getState().entries.size).toBe(16);
  });
});
