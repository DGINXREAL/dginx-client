import { describe, it, expect, beforeEach } from 'vitest';

describe('schemaStore', () => {
  beforeEach(async () => {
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
});
