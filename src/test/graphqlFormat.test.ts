import { describe, it, expect } from 'vitest';
import { graphqlFormat } from '@/renderer/components/editor/graphqlFormat';

describe('graphqlFormat', () => {
  it('pretty-prints a valid query', () => {
    const r = graphqlFormat('query Hello{user(id:1){name email}}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toContain('query Hello');
    expect(r.value).toContain('  user(id: 1)');
    expect(r.value).toContain('    name');
  });

  it('preserves operation name and variables', () => {
    const r = graphqlFormat('query Q($id:ID!){country(code:$id){name}}');
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toContain('query Q($id: ID!)');
    expect(r.value).toContain('country(code: $id)');
  });

  it('returns ok:false with message on invalid GraphQL', () => {
    const r = graphqlFormat('query { broken');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected error');
    expect(typeof r.message).toBe('string');
    expect(r.message.length).toBeGreaterThan(0);
  });
});
